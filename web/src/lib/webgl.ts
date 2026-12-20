/** true bila peramban bisa menggambar WebGL 2, syarat maket 3D. */
export function adaWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}
