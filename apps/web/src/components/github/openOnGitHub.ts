import { readLocalApi } from "../../localApi";

export function openOnGitHub(path: string) {
  void readLocalApi()
    ?.shell.openExternal(`https://github.com/${path}`)
    .catch(() => undefined);
}
