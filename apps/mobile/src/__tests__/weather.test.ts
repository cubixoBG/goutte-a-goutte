// Météo et position : libellés, position arrondie, refus et pannes.
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as Location from 'expo-location';

import { getApproximatePosition } from '../utils/position';
import { describeRain, describeWeather } from '../utils/weather';

jest.mock('expo-location', () => ({
  Accuracy: { Low: 2 },
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
const mocked = (fn: unknown) => fn as jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const permission = mocked(Location.requestForegroundPermissionsAsync);
const services = mocked(Location.hasServicesEnabledAsync);
const position = mocked(Location.getCurrentPositionAsync);

describe('météo', () => {
  it('traduit les codes météo, même inconnus', () => {
    expect([0, 1, 3, 45, 55, 61, 71, 80, 85, 95].map((c) => describeWeather(c).label)).toEqual([
      'Ciel dégagé', 'Quelques nuages', 'Ciel couvert', 'Brouillard', 'Bruine', 'Pluie', 'Neige', 'Averses', 'Averses de neige', 'Orage',
    ]);
    for (const code of [null, -1, 100]) expect(describeWeather(code).label).toBe('Temps inconnu');
  });

  it('décrit la pluie prévue', () => {
    expect(describeRain(0)).toBe('Pas de pluie prévue dans les 12 h');
    expect(describeRain(2.34)).toBe('2,3 mm de pluie prévus dans les 12 h');
  });
});

describe('position', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    permission.mockResolvedValue({ granted: true, canAskAgain: true });
    services.mockResolvedValue(true);
    position.mockResolvedValue({ coords: { latitude: 45.043219, longitude: -3.885678, accuracy: 5 } });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('arrondie à environ 1 km, sans rien d’autre, avec une précision faible', async () => {
    expect(await getApproximatePosition()).toEqual({ lat: 45.04, lon: -3.89 });
    expect(position).toHaveBeenCalledWith({ accuracy: Location.Accuracy.Low });
  });

  it('refus : position jamais lue ; réglages proposés seulement si Android ne redemande plus', async () => {
    permission.mockResolvedValue({ granted: false, canAskAgain: true });
    await expect(getApproximatePosition()).rejects.toMatchObject({ settings: false });
    permission.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(getApproximatePosition()).rejects.toMatchObject({ settings: true });
    expect(position).not.toHaveBeenCalled();
  });

  it('localisation désactivée ou en panne : message clair', async () => {
    services.mockResolvedValue(false);
    await expect(getApproximatePosition()).rejects.toThrow('Activez la localisation');
    services.mockResolvedValue(true);
    position.mockRejectedValue(new Error('détail technique'));
    await expect(getApproximatePosition()).rejects.toThrow('Position introuvable');
  });

  it('n’attend pas indéfiniment', async () => {
    jest.useFakeTimers();
    position.mockReturnValue(new Promise(() => {}));
    const result = expect(getApproximatePosition()).rejects.toThrow('Position introuvable');
    await jest.advanceTimersByTimeAsync(20_000);
    await result;
  });
});
