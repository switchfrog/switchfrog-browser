// ABOUTME: Applies the same engine-floor selection to hosted tags and npm loaders.
import floor from "./v2-browser-floor.json";

function supportsSafari(major: string, minor: string): boolean {
  return (
    Number(major) > floor.safari.major ||
    (Number(major) === floor.safari.major && Number(minor) >= floor.safari.minor)
  );
}
export function supportsBrowserSdk(userAgent: string): boolean {
  // iOS wrappers use the OS WebKit engine. Desktop and Android Chromium share its major number.
  const ios = /(?:iPhone OS|CPU OS) (\d+)[_.](\d+)/.exec(userAgent);
  if (ios) return supportsSafari(ios[1]!, ios[2]!);
  const edge = /Edg(?:A)?\/(\d+)/.exec(userAgent);
  if (edge) return Number(edge[1]) >= floor.edge;
  const chromium = /(?:Chrome|Chromium)\/(\d+)/.exec(userAgent);
  if (chromium) return Number(chromium[1]) >= floor.chrome;
  const firefox = /Firefox\/(\d+)/.exec(userAgent);
  if (firefox) return Number(firefox[1]) >= floor.firefox;
  const safari = /Version\/(\d+)\.(\d+).*Safari\//.exec(userAgent);
  if (safari) return supportsSafari(safari[1]!, safari[2]!);
  return true;
}
