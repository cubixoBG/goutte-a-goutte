/** JSON modifiable à la main en base : illisible = undefined (la validation zod le refusera). */
export function parseJson(text: string | undefined): unknown {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}
