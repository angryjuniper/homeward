// Opens Jellyfin through jellyfin-plugin-vizio's launch link. The plugin tells the TV to open
// Jellyfin, already signed in if that is set up.

// The plugin itself waits up to 10 s for the TV.
const TIMEOUT_MS = 12_000;

export async function launchJellyfin(launchUrl, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(launchUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Error("Jellyfin's server didn't answer");
  }
  const html = await response.text();
  // The plugin answers 200 whether or not the launch worked, so the page text is what counts.
  if (response.ok && html.includes('Launched on the TV')) return;
  if (response.status === 404) throw new Error('The Jellyfin plugin is not installed at that address');
  const detail = /<p>([^<]*)<\/p>/.exec(html)?.[1];
  throw new Error(detail || `Jellyfin's server returned HTTP ${response.status}`);
}
