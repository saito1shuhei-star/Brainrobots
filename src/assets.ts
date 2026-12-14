// The single-file build supplies a URL table before the bundled game starts.
declare const BRAINROBOTS_ASSETS: Record<string,string> | undefined

export const portable = typeof BRAINROBOTS_ASSETS !== 'undefined'
export function asset(path: string) {
  return portable ? BRAINROBOTS_ASSETS![path] : import.meta.env.BASE_URL + path
}
