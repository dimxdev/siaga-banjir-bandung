/** Shader medan, dinding keping wilayah, dan butiran hujan. Semuanya ikut kabut adegan. */
import * as THREE from 'three'
import { EXAG } from './peta'

export const CAHAYA = new THREE.Vector3(-0.55, 0.78, -0.3).normalize()
export const WARNA_KABUT = '#E6F0F2'

/**
 * Shader di sini menghitung warna langsung dalam ruang sRGB (seperti palet dan tampilan maket lama), jadi warna kabut
 * yang disimpan three.js dalam ruang linear diubah dulu ke sRGB sebelum dicampur.
 */
const KABUT = /* glsl */ `
  #ifdef USE_FOG
    float faktorKabut = smoothstep(fogNear, fogFar, vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, sRGBTransferOETF(vec4(fogColor, 1.0)).rgb, faktorKabut);
  #endif
`

/** Warna sRGB mentah untuk uniform shader ini (tanpa konversi ke ruang linear). */
export function warnaMentah(hex: string) {
  const c = new THREE.Color()
  const n = parseInt(hex.replace('#', ''), 16)
  c.r = ((n >> 16) & 255) / 255
  c.g = ((n >> 8) & 255) / 255
  c.b = (n & 255) / 255
  return c
}

const vertexMedan = /* glsl */ `
  #include <fog_pars_vertex>
  uniform vec4 uTenggelam;
  uniform float uDalam;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vY;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vec3 p = position;
    vY = p.y;
    // Relief Jawa Barat diturunkan di bawah maket beresolusi tinggi supaya keduanya tidak saling tembus.
    if (p.x > uTenggelam.x && p.x < uTenggelam.z && p.z > uTenggelam.y && p.z < uTenggelam.w) p.y -= uDalam;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 dunia = modelMatrix * vec4(p, 1.0);
    vPos = dunia.xyz;
    vec4 mvPosition = viewMatrix * dunia;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentMedan = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D uIndeks;
  uniform vec2 uUkuran;
  uniform sampler2D uPalet;
  uniform vec3 uCahaya;
  uniform float uKontur;
  uniform float uWaktu;
  uniform vec4 uWarnaTetap;
  uniform float uPudar;
  uniform vec3 uLatar;
  uniform sampler2D uGenang;
  uniform vec3 uAir;
  uniform sampler2D uBayang;
  uniform float uBayangAda;
  uniform vec4 uMatahari;
  uniform vec4 uAwan;
  uniform vec4 uRona;
  uniform vec3 uLatarBawah;
  uniform float uTinggiLayar;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vY;
  varying vec3 vPos;

  float indeksDi(vec2 ij) {
    ivec2 p = ivec2(clamp(ij, vec2(0.0), uUkuran - 1.0));
    return floor(texelFetch(uIndeks, p, 0).r * 255.0 + 0.5);
  }
  vec4 warnaDi(float k) {
    return texelFetch(uPalet, ivec2(int(k), 0), 0);
  }
  float acak(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float derau(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(acak(i), acak(i + vec2(1.0, 0.0)), u.x), mix(acak(i + vec2(0.0, 1.0)), acak(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  // Acak tanpa sin, tetap stabil untuk koordinat besar (pola awan terus bergeser).
  float acakAwan(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float derauAwan(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(acakAwan(i), acakAwan(i + vec2(1.0, 0.0)), u.x), mix(acakAwan(i + vec2(0.0, 1.0)), acakAwan(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    // Warna wilayah dicampur dari empat titik grid terdekat supaya batasnya halus.
    vec2 st = vUv * uUkuran - 0.5;
    vec2 i0 = floor(st);
    vec2 f = st - i0;
    float k00 = indeksDi(i0);
    float k10 = indeksDi(i0 + vec2(1.0, 0.0));
    float k01 = indeksDi(i0 + vec2(0.0, 1.0));
    float k11 = indeksDi(i0 + vec2(1.0, 1.0));
    vec4 c = mix(mix(warnaDi(k00), warnaDi(k10), f.x), mix(warnaDi(k01), warnaDi(k11), f.x), f.y);
    float air = mix(mix(step(253.5, k00), step(253.5, k10), f.x), mix(step(253.5, k01), step(253.5, k11), f.x), f.y);
    float waduk = mix(mix(step(254.5, k00), step(254.5, k10), f.x), mix(step(254.5, k01), step(254.5, k11), f.x), f.y);
    if (uWarnaTetap.a > 0.0) {
      c = uWarnaTetap;
      air = 0.0;
      waduk = 0.0;
    }

    vec3 n = normalize(vN);
    float langit = 0.5 + 0.5 * n.y;
    // Rona langit hanya mengubah warna dasar medan; warna status tetap sama dengan legenda.
    vec3 dasar = mix(vec3(0.918, 0.953, 0.953), vec3(0.988, 0.992, 0.992), smoothstep(0.8, 7.5, vY)) * uRona.rgb;
    vec3 warna = mix(dasar, c.rgb, c.a);

    // Cahaya peta dari barat laut selalu ada supaya relief terbaca. Di siang hari matahari sungguhan ikut menyinari,
    // lengkap dengan bayangan gunung (uBayang) dan bayangan awan. Keduanya dinormalkan terhadap tanah datar,
    // jadi dataran tetap sama terangnya dan yang berubah hanya lereng dan bayangannya.
    float rel = max(dot(n, uCahaya), 0.0) / max(uCahaya.y, 0.25);
    float awan = 0.0;
    if (uMatahari.w > 0.0) {
      vec3 L = uMatahari.xyz;
      float sinar = mix(1.0, texture2D(uBayang, vUv).r, uBayangAda);
      // Sisi teduh tetap mendapat cahaya langit (0,35) supaya bayangan lembut dan warna status tidak menjadi kusam.
      float relMatahari = max(max(dot(n, L), 0.0) / max(L.y, 0.25) * sinar, 0.35);
      // Matahari tengah hari hampir tegak lurus dan meratakan relief, jadi saat itu cahaya peta tetap dominan.
      rel = mix(rel, relMatahari, uMatahari.w * (1.0 - 0.75 * smoothstep(0.55, 0.95, L.y)));
      if (uAwan.w > 0.0) {
        // Pola awan setinggi 13 km diproyeksikan ke medan searah sinar matahari; awan meredupkan sinar langsung.
        vec2 p = vPos.xz + L.xz / max(L.y, 0.2) * (13.0 - vY);
        // Gumpalan awan selebar 5-10 km; ambang uAwan.z = 0,6 menutup sekitar seperlima langit.
        vec2 q = p * 0.09 + uAwan.xy;
        float f = derauAwan(q) * 0.55 + derauAwan(q * 2.07 + 13.1) * 0.3 + derauAwan(q * 4.3 - 7.7) * 0.15;
        awan = smoothstep(uAwan.z, uAwan.z + 0.05, f) * uAwan.w;
        // Di bawah awan tanah lebih redup, tetapi relief tetap terbaca karena cahaya langit masih ada.
        rel *= 1.0 - 0.5 * awan;
      }
    }
    float dif = 0.78 * (1.0 + (rel - 1.0) * uRona.a);
    // Lereng yang membelakangi cahaya condong ke biru batu, bukan sekadar digelapkan,
    // supaya warna oranye Waspada tidak berubah menjadi cokelat di bagian teduh.
    vec3 bayang = vec3(0.33, 0.42, 0.53);
    float terang = 0.5 + 0.47 * clamp(dif, 0.0, 1.0) + 0.15 * langit;
    warna *= 0.78 + 0.22 * min(terang, 1.0) + 0.6 * max(terang - 1.0, 0.0);
    warna = mix(warna, bayang, clamp(1.0 - terang, 0.0, 0.5) * 0.85);

    // Simulasi genangan: air dianggap rata di muka uAir.x (m), hanya di titik yang tersambung ke dasar cekungan.
    // uGenang menyimpan muka air terendah yang membuat tiap titik terendam (uAir.y + kode * uAir.z).
    float basah = 0.0;
    float dalamAir = 0.0;
    float fwD = 1.0;
    if (uAir.x > 0.0) {
      float muka = uAir.y + texture2D(uGenang, vUv).r * 255.0 * uAir.z;
      float fwM = max(fwidth(muka), 0.05);
      dalamAir = uAir.x - vY / ${EXAG.toFixed(6)};
      fwD = max(fwidth(dalamAir), 0.02);
      basah = (1.0 - smoothstep(-fwM, fwM, muka - uAir.x)) * smoothstep(-0.5 * fwD, fwD, dalamAir);
    }

    // Kontur 100 m memudar di lereng curam dan dari jauh; kontur 500 m bertahan lebih lama.
    float h = vY / uKontur;
    float fw = fwidth(h);
    float garis = (1.0 - smoothstep(0.0, fw * 1.25, abs(fract(h - 0.5) - 0.5))) * (1.0 - smoothstep(0.22, 0.45, fw));
    float h5 = h / 5.0;
    float fw5 = fwidth(h5);
    float utama = (1.0 - smoothstep(0.0, fw5 * 1.5, abs(fract(h5 - 0.5) - 0.5))) * (1.0 - smoothstep(0.25, 0.5, fw5));
    warna = mix(warna, bayang, max(garis * 0.17, utama * 0.3) * (1.0 - air) * (1.0 - basah));

    if (air > 0.001) {
      vec3 keKamera = normalize(cameraPosition - vPos);
      float fresnel = pow(1.0 - clamp(keKamera.y, 0.0, 1.0), 3.0);
      vec2 q = vPos.xz;
      float skala = fwidth(q.x) + fwidth(q.y);
      // Kilau hanya di waduk: derau acak yang bergeser pelan, memudar bila dilihat dari jauh.
      float n = derau(q * 2.1 + vec2(uWaktu * 0.32, uWaktu * 0.17)) * 0.6 + derau(q * 4.3 - vec2(uWaktu * 0.23, uWaktu * 0.29)) * 0.4;
      float kilau = smoothstep(0.66, 0.8, n) * waduk * (1.0 - smoothstep(0.08, 0.3, skala));
      vec3 cair = c.rgb * (0.96 + 0.06 * clamp(dif, 0.0, 1.0)) * mix(vec3(1.0), uRona.rgb, 0.6);
      cair = mix(cair, vec3(0.94, 0.98, 0.99), fresnel * 0.55);
      cair += kilau * 0.22;
      warna = mix(warna, cair, air);
    }
    if (basah > 0.001) {
      // Satu rona biru, makin gelap makin dalam (skala log sampai 30 m). Permukaannya datar, jadi tanpa bayangan lereng.
      float t = clamp(log(1.0 + max(dalamAir, 0.0)) / log(31.0), 0.0, 1.0);
      vec3 cair = t < 0.5
        ? mix(vec3(0.620, 0.831, 0.929), vec3(0.239, 0.580, 0.800), t * 2.0)
        : mix(vec3(0.239, 0.580, 0.800), vec3(0.071, 0.329, 0.549), t * 2.0 - 1.0);
      vec3 keKamera = normalize(cameraPosition - vPos);
      cair = mix(cair, vec3(0.94, 0.98, 0.99), pow(1.0 - clamp(keKamera.y, 0.0, 1.0), 3.0) * 0.3);
      // Garis tepi air setebal dua-tiga piksel supaya batas genangan terbaca di atas medan yang terang.
      cair = mix(cair, vec3(0.96, 0.99, 1.0), (1.0 - smoothstep(0.0, fwD * 2.5, dalamAir)) * 0.55);
      warna = mix(warna, cair, basah);
    }
    if (uPudar > 0.0) {
      // Tepi grid memudar ke warna latar supaya peta tidak terlihat seperti lembaran persegi.
      // Warna latar mengikuti gradasi langit di belakang kanvas: uLatar di atas, uLatarBawah di bawah.
      vec2 sel = min(vUv, 1.0 - vUv) * uUkuran;
      vec3 latar = mix(uLatarBawah, uLatar, clamp(gl_FragCoord.y / uTinggiLayar, 0.0, 1.0));
      warna = mix(latar, warna, smoothstep(0.0, uPudar, min(sel.x, sel.y)));
    }
    gl_FragColor = vec4(warna, 1.0);
    ${KABUT}
  }
`

export type OpsiMedan = {
  indeks: THREE.Texture
  ukuran: [number, number]
  palet: THREE.Texture
  tenggelam?: [number, number, number, number]
  dalam?: number
  warnaTetap?: THREE.Vector4
  /** lebar pudar di tepi grid, dalam titik grid */
  pudar?: number
  /** muka genang per titik grid (R8, filter linear) untuk simulasi naikkan air */
  genang?: { tekstur: THREE.Texture; awal: number; langkah: number }
  /** bayangan gunung per titik grid (R8): 1 terkena matahari, 0 tertutup */
  bayang?: THREE.Texture
  /** uniform cahaya yang dibagi semua bahan medan satu adegan */
  cahaya?: CahayaAdegan
}

/** Uniform bersama satu adegan: matahari, awan, rona langit, dan warna latar. Mengubah nilainya cukup sekali. */
export type CahayaAdegan = {
  /** xyz arah ke matahari, w bobotnya (0 malam, 1 siang) */
  uMatahari: { value: THREE.Vector4 }
  /** xy geser pola awan, z ambang tutupan awan, w kekuatan bayang awan */
  uAwan: { value: THREE.Vector4 }
  /** rgb pengali warna dasar medan, a kontras bayang lereng */
  uRona: { value: THREE.Vector4 }
  /** 0..1, bayangan gunung memudar masuk saat pertama kali selesai dihitung */
  uBayangAda: { value: number }
  uLatar: { value: THREE.Color }
  uLatarBawah: { value: THREE.Color }
  /** tinggi kanvas dalam piksel perangkat, untuk gradasi latar */
  uTinggiLayar: { value: number }
}

export function buatCahayaAdegan(): CahayaAdegan {
  return {
    uMatahari: { value: new THREE.Vector4(0, 1, 0, 0) },
    uAwan: { value: new THREE.Vector4(0, 0, 0.6, 0) },
    uRona: { value: new THREE.Vector4(1, 1, 1, 1) },
    uBayangAda: { value: 0 },
    uLatar: { value: warnaMentah(WARNA_KABUT) },
    uLatarBawah: { value: warnaMentah(WARNA_KABUT) },
    uTinggiLayar: { value: 1 },
  }
}

export function bahanMedan(o: OpsiMedan) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog])
  Object.assign(uniforms, {
    uIndeks: { value: o.indeks },
    uUkuran: { value: new THREE.Vector2(...o.ukuran) },
    uPalet: { value: o.palet },
    uCahaya: { value: CAHAYA },
    uKontur: { value: 100 * EXAG },
    uWaktu: { value: 0 },
    uTenggelam: { value: new THREE.Vector4(...(o.tenggelam ?? [1, 1, -1, -1])) },
    uDalam: { value: o.dalam ?? 0 },
    uWarnaTetap: { value: o.warnaTetap ?? new THREE.Vector4(0, 0, 0, 0) },
    uPudar: { value: o.pudar ?? 0 },
    uGenang: { value: o.genang?.tekstur ?? null },
    // x: muka air (m), negatif berarti simulasi mati; y dan z: penerjemah kode tekstur ke meter
    uAir: { value: new THREE.Vector3(-1, o.genang?.awal ?? 0, o.genang?.langkah ?? 1) },
    uBayang: { value: o.bayang ?? null },
    ...(o.cahaya ?? buatCahayaAdegan()),
  })
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertexMedan,
    fragmentShader: fragmentMedan,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
}

/** Tekstur indeks wilayah (1 byte per titik grid) untuk dibaca shader dengan texelFetch. */
export function teksturIndeks(data: Uint8Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

/** Tekstur bayangan gunung (1 byte per texel), awalnya terang semua sampai bayangan selesai dihitung. */
export function teksturBayang(w: number, h: number) {
  return teksturGenang(new Uint8Array(w * h).fill(255), w, h)
}

/** Tekstur muka genang (1 byte per titik grid) dengan filter linear supaya tepi air halus. */
export function teksturGenang(data: Uint8Array, w: number, h: number) {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.generateMipmaps = false
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

export function teksturPalet() {
  const t = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.magFilter = THREE.NearestFilter
  t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
}

// ----------------------------------------------------------------------------- dinding keping
const vertexDinding = /* glsl */ `
  #include <fog_pars_vertex>
  attribute float aBawah;
  uniform float uAngkat;
  varying float vBawah;
  varying vec3 vN;
  void main() {
    vec3 p = position;
    p.y -= aBawah * (uAngkat + 0.05);
    vBawah = aBawah;
    vN = normal;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
const fragmentDinding = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uWarna;
  uniform vec3 uCahaya;
  varying float vBawah;
  varying vec3 vN;
  void main() {
    vec3 arah = normalize(vec3(uCahaya.x, 0.0, uCahaya.z));
    float terang = max(dot(normalize(vN), arah), 0.0);
    // Sisi teduh condong ke biru batu (bukan digelapkan) supaya dinding oranye tidak tampak cokelat.
    vec3 c = mix(uWarna, vec3(0.33, 0.42, 0.53), (1.0 - terang) * 0.3 + vBawah * 0.12);
    gl_FragColor = vec4(c * (0.9 + 0.1 * terang), 1.0);
    ${KABUT}
  }
`
export function bahanDinding(warna: THREE.Color) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog])
  Object.assign(uniforms, { uWarna: { value: warna }, uCahaya: { value: CAHAYA }, uAngkat: { value: 0 } })
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertexDinding,
    fragmentShader: fragmentDinding,
    fog: true,
    side: THREE.DoubleSide,
  })
}

// ----------------------------------------------------------------------------- bayangan alas maket
/** Bayangan lunak berbentuk persegi panjang di bawah balok maket; ukuran dalam km. */
export function bahanBayangan(setengah: [number, number], kabur: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uSetengah: { value: new THREE.Vector2(...setengah) }, uKabur: { value: kabur } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uSetengah;
      uniform float uKabur;
      varying vec2 vP;
      void main() {
        vec2 q = abs(vP) - uSetengah;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        gl_FragColor = vec4(0.043, 0.122, 0.2, 0.2 * (1.0 - smoothstep(-uKabur * 0.35, uKabur, d)));
      }
    `,
    transparent: true,
    depthWrite: false,
  })
}

// ----------------------------------------------------------------------------- hujan
const vertexHujan = /* glsl */ `
  #include <fog_pars_vertex>
  attribute vec2 aDasar;
  attribute vec3 aAcak;
  uniform vec2 uPusat;
  uniform float uLuas;
  uniform float uWaktu;
  uniform float uTinggiJatuh;
  uniform float uLebar;
  uniform vec2 uLayar;
  uniform sampler2D uHujan;
  uniform sampler2D uTanah;
  uniform vec4 uBatas;
  varying float vAlfa;
  void main() {
    // Butiran tersebar di persegi yang mengikuti pusat pandangan; posisinya tetap di dunia, hanya berpindah kotak.
    vec2 rel = mod(aDasar * uLuas - uPusat + 0.5 * uLuas, uLuas) - 0.5 * uLuas;
    vec2 xz = uPusat + rel;
    vec2 uvg = (xz - uBatas.xy) / (uBatas.zw - uBatas.xy);
    float di = step(0.0, uvg.x) * step(0.0, uvg.y) * step(uvg.x, 1.0) * step(uvg.y, 1.0);
    float hujan = texture2D(uHujan, uvg).r * di;
    float tanah = texture2D(uTanah, uvg).r;
    float hidup = step(aAcak.y, hujan);
    float p = fract(aAcak.x + uWaktu / 0.85);
    float tinggi = (1.0 - p) * uTinggiJatuh;
    vec3 kepala = vec3(xz.x + tinggi * 0.18, tanah + tinggi, xz.y);
    float panjang = uTinggiJatuh * 0.26 * aAcak.z;
    vec3 ekor = kepala + vec3(0.18 * panjang, panjang, 0.0);
    vec4 ck = projectionMatrix * viewMatrix * vec4(kepala, 1.0);
    vec4 ce = projectionMatrix * viewMatrix * vec4(ekor, 1.0);
    vec2 arah = (ce.xy / ce.w - ck.xy / ck.w) * uLayar;
    float l = length(arah);
    arah = l > 1e-5 ? arah / l : vec2(0.0, 1.0);
    vec2 tegak = vec2(-arah.y, arah.x);
    vec4 c = mix(ck, ce, position.y);
    c.xy += tegak * position.x * 2.0 * uLebar / uLayar * c.w;
    gl_Position = c;
    vAlfa = hidup * smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.92, 1.0, p)) * (1.0 - position.y);
    vec4 mvPosition = viewMatrix * vec4(mix(kepala, ekor, position.y), 1.0);
    #include <fog_vertex>
  }
`
const fragmentHujan = /* glsl */ `
  #include <fog_pars_fragment>
  uniform vec3 uWarna;
  uniform float uOpasitas;
  varying float vAlfa;
  void main() {
    gl_FragColor = vec4(uWarna, vAlfa * uOpasitas);
    ${KABUT}
  }
`
export function bahanHujan(hujan: THREE.Texture, tanah: THREE.Texture, batas: [number, number, number, number]) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog])
  Object.assign(uniforms, {
    uPusat: { value: new THREE.Vector2() },
    uLuas: { value: 200 },
    uWaktu: { value: 0 },
    uTinggiJatuh: { value: 12 },
    uLebar: { value: 1.3 },
    uLayar: { value: new THREE.Vector2(1, 1) },
    uHujan: { value: hujan },
    uTanah: { value: tanah },
    uBatas: { value: new THREE.Vector4(...batas) },
    uWarna: { value: warnaMentah('#3A74A3') },
    uOpasitas: { value: 0.42 },
  })
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertexHujan,
    fragmentShader: fragmentHujan,
    fog: true,
    transparent: true,
    depthWrite: false,
  })
}
