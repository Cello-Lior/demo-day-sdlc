// Starts a browser download of a Blob under the given file name.
export default function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick so the browser has started reading the URL.
  setTimeout(() => URL.revokeObjectURL(url));
}
