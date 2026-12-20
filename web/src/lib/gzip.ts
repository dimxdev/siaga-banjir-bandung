/**
 * Buka berkas .gz di browser. Sebagian server (misalnya `vite preview`) sudah membukanya lewat Content-Encoding,
 * sehingga isinya tiba mentah; GitHub Pages mengirimnya apa adanya. Dua byte pertama gzip selalu 1f 8b.
 */
export async function bukaGzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength))
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
