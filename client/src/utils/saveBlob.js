// Firefox and older Safari can cancel the download if the object URL is revoked
// too soon, so it is kept alive for a while (as FileSaver-style helpers do).
const REVOKE_DELAY_MS = 40000;

// Starts a browser download of a Blob under the given file name.
export default function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
