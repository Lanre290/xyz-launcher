import { Skia } from '@shopify/react-native-skia';

/**
 * Shared SkSL procedural flowing-silk wallpaper generator (4 presets):
 * 0 = liquid-ocean (iOS 26 cobalt/teal waves)
 * 1 = warm-taupe   (Apple warm metallic silk waves, matching Reference #5)
 * 2 = sunset-glass (warm dusk coral/indigo waves)
 * 3 = aurora-mist  (deep emerald/violet northern light ribbons)
 *
 * Used BOTH by LiquidBackdrop (full screen) and by the LiquidGlassSurface
 * SDF refraction shader so wallpaper curves bend seamlessly at every glass rim!
 */
const WALLPAPER_EVAL_GLSL = `
vec3 evalWallpaper(vec2 uv, float preset) {
  // Flowing organic silk ribbons with high-contrast specular ridges
  float w1 = sin(uv.x * 3.4 + uv.y * 2.1 + sin(uv.y * 3.8 - uv.x * 1.4) * 0.9);
  float w2 = cos(uv.y * 4.2 - uv.x * 2.6 + cos(uv.x * 3.1 + uv.y * 1.7) * 0.85);
  float ridge = smoothstep(-0.15, 0.95, sin((uv.x * 2.5 - uv.y * 3.1) + w1 * 0.85));
  float ribbon = smoothstep(0.35, 0.98, abs(sin((uv.x * 1.9 + uv.y * 2.8) + w2 * 0.75)));
  float specLine = pow(max(0.0, 1.0 - abs(w1 - w2 * 0.65) * 1.45), 3.2);

  if (preset < 0.5) {
    // 0: Liquid Ocean (deep cobalt, luminous teal, crisp cyan highlights)
    vec3 deep = vec3(0.035, 0.11, 0.30);
    vec3 mid  = vec3(0.08, 0.36, 0.68);
    vec3 teal = vec3(0.14, 0.66, 0.68);
    vec3 hi   = vec3(0.58, 0.92, 0.96);
    vec3 c = mix(deep, mid, clamp(0.45 + 0.45 * w1, 0.0, 1.0));
    c = mix(c, teal, ridge * 0.65);
    c = mix(c, deep * 0.75, ribbon * 0.35);
    c += hi * specLine * 0.42;
    return c;
  } else if (preset < 1.5) {
    // 1: Warm Taupe (sculpted bronze/silver silk waves like Reference #5)
    vec3 shadow = vec3(0.16, 0.14, 0.12);
    vec3 taupe  = vec3(0.44, 0.39, 0.35);
    vec3 sand   = vec3(0.68, 0.63, 0.58);
    vec3 pearl  = vec3(0.92, 0.89, 0.85);
    vec3 c = mix(shadow, taupe, clamp(0.5 + 0.5 * w1, 0.0, 1.0));
    c = mix(c, sand, ridge * 0.68);
    c = mix(c, shadow * 0.85, ribbon * 0.38);
    c += pearl * specLine * 0.48;
    return c;
  } else if (preset < 2.5) {
    // 2: Sunset Glass (indigo, rose gold, warm amber silk)
    vec3 night = vec3(0.10, 0.11, 0.24);
    vec3 plum  = vec3(0.42, 0.24, 0.44);
    vec3 coral = vec3(0.76, 0.43, 0.38);
    vec3 gold  = vec3(0.98, 0.78, 0.58);
    vec3 c = mix(night, plum, clamp(0.45 + 0.5 * w1, 0.0, 1.0));
    c = mix(c, coral, ridge * 0.62);
    c = mix(c, night * 0.8, ribbon * 0.32);
    c += gold * specLine * 0.45;
    return c;
  } else {
    // 3: Aurora Mist (midnight, emerald teal, luminous lavender)
    vec3 dark   = vec3(0.03, 0.10, 0.14);
    vec3 sea    = vec3(0.08, 0.36, 0.40);
    vec3 violet = vec3(0.24, 0.28, 0.58);
    vec3 mint   = vec3(0.52, 0.94, 0.80);
    vec3 c = mix(dark, sea, clamp(0.5 + 0.45 * w1, 0.0, 1.0));
    c = mix(c, violet, ribbon * 0.5);
    c += mint * specLine * 0.44;
    return c;
  }
}
`;

/**
 * Full-screen wallpaper shader (used by LiquidBackdrop).
 */
export const WALLPAPER_RUNTIME_EFFECT = Skia.RuntimeEffect.Make(`
uniform vec2 resolution;
uniform float preset;
uniform float parallaxX;

${WALLPAPER_EVAL_GLSL}

half4 main(vec2 fragCoord) {
  vec2 uv = (fragCoord + vec2(parallaxX, 0.0)) / max(resolution, vec2(1.0));
  vec3 col = evalWallpaper(uv, preset);
  return half4(col, 1.0);
}
`);

/**
 * Shared Rounded-Box SDF + Apple Liquid Glass convex-lens refraction math.
 *
 * - Center of glass: optically crystal-clear (tiny micro-blur + minimal tint, zero milky wash).
 * - Outer 16px bezel: Snell-inspired radial lens displacement that visibly bends & magnifies
 *   wallpaper curves + subtle RGB chromatic dispersion + razor-sharp 1px Fresnel specular rim.
 */
const LIQUID_GLASS_SDF_HELPERS = `
float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec2 sdRoundedBoxNormal(vec2 p, vec2 b, float r) {
  float eps = 1.0;
  float dx = sdRoundedBox(p + vec2(eps, 0.0), b, r) - sdRoundedBox(p - vec2(eps, 0.0), b, r);
  float dy = sdRoundedBox(p + vec2(0.0, eps), b, r) - sdRoundedBox(p - vec2(0.0, eps), b, r);
  return normalize(vec2(dx, dy) + vec2(0.0001));
}
`;

/**
 * Procedural Liquid Glass Refraction Shader (zero texture upload, 120 FPS).
 */
export const LIQUID_GLASS_PROCEDURAL_EFFECT = Skia.RuntimeEffect.Make(`
uniform vec2 cardSize;
uniform vec2 cardOrigin;
uniform vec2 screenSize;
uniform float radius;
uniform float preset;
uniform float parallaxX;
uniform float tintAlpha;

${WALLPAPER_EVAL_GLSL}
${LIQUID_GLASS_SDF_HELPERS}

vec3 sampleBg(vec2 screenPos) {
  vec2 uv = (screenPos + vec2(parallaxX, 0.0)) / max(screenSize, vec2(1.0));
  return evalWallpaper(uv, preset);
}

half4 main(vec2 fragCoord) {
  vec2 halfSize = cardSize * 0.5;
  vec2 p = fragCoord - halfSize;
  float r = min(radius, min(halfSize.x, halfSize.y));
  float dist = sdRoundedBox(p, halfSize, r);

  if (dist > 0.5) {
    return half4(0.0);
  }

  float edgeDist = max(0.0, -dist);
  float bezel = min(24.0, min(halfSize.x, halfSize.y) * 0.55);
  float t = clamp(1.0 - edgeDist / max(bezel, 1.0), 0.0, 1.0);

  // Outward normal for sculptural Apple Liquid Glass convex-lens edge bending
  vec2 n = sdRoundedBoxNormal(p, halfSize, r);
  // Subtle interior barrel magnification + strong curved-bezel refraction
  vec2 normP = p / max(halfSize, vec2(1.0));
  vec2 barrelShift = normP * 5.0 * (1.0 - t * 0.5);
  float refractPx = pow(t, 1.75) * 30.0;
  vec2 screenPos = cardOrigin + fragCoord;
  vec2 refracted = screenPos - n * refractPx - barrelShift;

  // Prismatic RGB chromatic dispersion along the curved bezel
  float disp = t * t * 3.8;
  float blurStep = mix(5.5, 1.2, t);
  float diag = blurStep * 0.7071;

  vec3 colCenter = vec3(
    sampleBg(refracted - n * disp).r,
    sampleBg(refracted).g,
    sampleBg(refracted + n * disp).b
  );
  // 9-tap circular optical blur (creamy glass blur in center, crisp distortion at rim)
  vec3 colSoft = (
    colCenter * 2.0 +
    sampleBg(refracted + vec2(blurStep, 0.0)) +
    sampleBg(refracted - vec2(blurStep, 0.0)) +
    sampleBg(refracted + vec2(0.0, blurStep)) +
    sampleBg(refracted - vec2(0.0, blurStep)) +
    sampleBg(refracted + vec2(diag, diag)) +
    sampleBg(refracted + vec2(-diag, diag)) +
    sampleBg(refracted + vec2(diag, -diag)) +
    sampleBg(refracted + vec2(-diag, -diag))
  ) / 10.0;

  // Crystal-clear interior tint (preserves rich contrast, zero milky wash)
  vec3 glassCol = mix(colSoft, vec3(1.0), tintAlpha);

  // Subtle icy-blue inner bevel refraction ring + directional caustic highlight
  float bevelBand = smoothstep(bezel, 2.5, edgeDist) * (1.0 - smoothstep(2.5, 0.4, edgeDist));
  vec2 lightDir = normalize(vec2(-0.70, -0.71));
  float dirLight = max(dot(n, lightDir), 0.0);
  float oppLight = max(dot(n, -lightDir), 0.0);
  glassCol += vec3(0.76, 0.92, 1.0) * bevelBand * 0.14;
  glassCol += vec3(1.0) * bevelBand * (0.06 + 0.18 * max(dirLight, oppLight * 0.75));

  // Razor-sharp 1px Fresnel specular rim highlight
  float rimMask = smoothstep(1.9, 0.35, edgeDist);
  float spec = pow(dirLight, 1.4) + pow(oppLight, 1.75) * 0.76;
  float rimIntensity = rimMask * (0.30 + 0.70 * clamp(spec, 0.0, 1.0));
  glassCol = mix(glassCol, vec3(1.0), clamp(rimIntensity, 0.0, 0.96));

  float aa = smoothstep(0.5, -0.5, dist);
  return half4(glassCol * aa, aa);
}
`);

/**
 * Photo-Wallpaper Liquid Glass Refraction Shader (samples user's custom gallery photo!).
 */
export const LIQUID_GLASS_PHOTO_EFFECT = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform vec2 imageSize;
uniform vec2 cardSize;
uniform vec2 cardOrigin;
uniform vec2 screenSize;
uniform float radius;
uniform float parallaxX;
uniform float tintAlpha;
uniform float heroMode;
uniform vec4 heroRect;

${LIQUID_GLASS_SDF_HELPERS}

vec2 coverUvToPx(vec2 screenPos) {
  vec2 uv = (screenPos + vec2(parallaxX, 0.0)) / max(screenSize, vec2(1.0));
  float screenAspect = screenSize.x / max(screenSize.y, 1.0);
  float imgAspect = imageSize.x / max(imageSize.y, 1.0);
  vec2 scaledUv = uv;
  if (imgAspect > screenAspect) {
    float scale = screenAspect / imgAspect;
    scaledUv.x = (uv.x - 0.5) * scale + 0.5;
  } else {
    float scale = imgAspect / screenAspect;
    scaledUv.y = (uv.y - 0.5) * scale + 0.5;
  }
  return clamp(scaledUv, vec2(0.0), vec2(1.0)) * imageSize;
}

vec3 samplePhoto(vec2 screenPos) {
  vec2 coverPx = coverUvToPx(screenPos);
  if (heroMode < 0.5) {
    return image.eval(coverPx).rgb;
  }

  // Approximate the blurred atmospheric bleed (Blur blur=44)
  float bOff = 28.0;
  vec3 bleedCol = (
    image.eval(coverPx).rgb +
    image.eval(coverUvToPx(screenPos + vec2(bOff, 0.0))).rgb +
    image.eval(coverUvToPx(screenPos - vec2(bOff, 0.0))).rgb +
    image.eval(coverUvToPx(screenPos + vec2(0.0, bOff))).rgb +
    image.eval(coverUvToPx(screenPos - vec2(0.0, bOff))).rgb
  ) * 0.2;

  // Sample the uncropped sharp hero cover at exact heroRect coordinates
  vec2 hUv = (screenPos - heroRect.xy) / max(heroRect.zw, vec2(1.0));
  float vy = smoothstep(0.0, 0.16, hUv.y) * (1.0 - smoothstep(0.84, 1.0, hUv.y));
  float vx = heroRect.x > 2.0
    ? smoothstep(0.0, 0.14, hUv.x) * (1.0 - smoothstep(0.86, 1.0, hUv.x))
    : step(0.0, hUv.x) * step(hUv.x, 1.0);
  float heroMask = clamp(vx * vy, 0.0, 1.0);

  vec2 heroPx = clamp(hUv, vec2(0.0), vec2(1.0)) * imageSize;
  vec3 heroCol = image.eval(heroPx).rgb;
  vec3 col = mix(bleedCol, heroCol, heroMask);

  // Match LockCoverOverlay's subtle vertical contrast scrim
  float sy = clamp(screenPos.y / max(screenSize.y, 1.0), 0.0, 1.0);
  float scrim = sy < 0.45
    ? mix(0.20, 0.02, sy / 0.45)
    : mix(0.02, 0.40, (sy - 0.45) / 0.55);
  return col * (1.0 - scrim);
}

half4 main(vec2 fragCoord) {
  vec2 halfSize = cardSize * 0.5;
  vec2 p = fragCoord - halfSize;
  float r = min(radius, min(halfSize.x, halfSize.y));
  float dist = sdRoundedBox(p, halfSize, r);

  if (dist > 0.5) {
    return half4(0.0);
  }

  float edgeDist = max(0.0, -dist);
  float bezel = min(24.0, min(halfSize.x, halfSize.y) * 0.55);
  float t = clamp(1.0 - edgeDist / max(bezel, 1.0), 0.0, 1.0);

  vec2 n = sdRoundedBoxNormal(p, halfSize, r);
  vec2 normP = p / max(halfSize, vec2(1.0));
  vec2 barrelShift = normP * 5.0 * (1.0 - t * 0.5);
  float refractPx = pow(t, 1.75) * 30.0;
  vec2 screenPos = cardOrigin + fragCoord;
  vec2 refracted = screenPos - n * refractPx - barrelShift;

  float disp = t * t * 3.8;
  float blurStep = mix(5.2, 1.2, t);
  float diag = blurStep * 0.7071;

  vec3 colCenter = vec3(
    samplePhoto(refracted - n * disp).r,
    samplePhoto(refracted).g,
    samplePhoto(refracted + n * disp).b
  );
  vec3 colSoft = (
    colCenter * 2.0 +
    samplePhoto(refracted + vec2(blurStep, 0.0)) +
    samplePhoto(refracted - vec2(blurStep, 0.0)) +
    samplePhoto(refracted + vec2(0.0, blurStep)) +
    samplePhoto(refracted - vec2(0.0, blurStep)) +
    samplePhoto(refracted + vec2(diag, diag)) +
    samplePhoto(refracted + vec2(-diag, diag)) +
    samplePhoto(refracted + vec2(diag, -diag)) +
    samplePhoto(refracted + vec2(-diag, -diag))
  ) / 10.0;

  vec3 glassCol = mix(colSoft, vec3(1.0), tintAlpha);

  float bevelBand = smoothstep(bezel, 2.5, edgeDist) * (1.0 - smoothstep(2.5, 0.4, edgeDist));
  vec2 lightDir = normalize(vec2(-0.70, -0.71));
  float dirLight = max(dot(n, lightDir), 0.0);
  float oppLight = max(dot(n, -lightDir), 0.0);
  glassCol += vec3(0.76, 0.92, 1.0) * bevelBand * 0.14;
  glassCol += vec3(1.0) * bevelBand * (0.06 + 0.18 * max(dirLight, oppLight * 0.75));

  float rimMask = smoothstep(1.9, 0.35, edgeDist);
  float spec = pow(dirLight, 1.4) + pow(oppLight, 1.75) * 0.76;
  float rimIntensity = rimMask * (0.30 + 0.70 * clamp(spec, 0.0, 1.0));
  glassCol = mix(glassCol, vec3(1.0), clamp(rimIntensity, 0.0, 0.96));

  float aa = smoothstep(0.5, -0.5, dist);
  return half4(glassCol * aa, aa);
}
`);

/**
 * Liquid Glass Clock Refraction Shader (Procedural Wallpaper):
 * Designed to be masked inside ultra-large Lock Screen clock glyphs via Skia <Mask>.
 * Applies optical lens magnification, curved vertical glass ripple distortion,
 * chromatic RGB dispersion, and creamy 9-tap circular blur — matching the exact
 * Liquid Glass optics of the launcher's Dock & Control Centre surfaces.
 */
export const LIQUID_GLASS_CLOCK_PROCEDURAL_EFFECT = Skia.RuntimeEffect.Make(`
uniform vec2 cardSize;
uniform vec2 cardOrigin;
uniform vec2 screenSize;
uniform float preset;
uniform float tintAlpha;

${WALLPAPER_EVAL_GLSL}

vec3 sampleBg(vec2 screenPos) {
  vec2 uv = screenPos / max(screenSize, vec2(1.0));
  return evalWallpaper(uv, preset);
}

half4 main(vec2 fragCoord) {
  vec2 halfSize = max(cardSize * 0.5, vec2(1.0));
  vec2 normP = (fragCoord - halfSize) / halfSize;
  float r2 = clamp(dot(normP, normP), 0.0, 1.4);

  // Convex glass barrel magnification + subtle vertical lens bending
  vec2 radialDir = normalize(normP + vec2(0.0001));
  vec2 lensShift = normP * (10.0 + 14.0 * r2) + vec2(sin(normP.y * 5.0) * 4.0, cos(normP.x * 4.5) * 3.0);
  vec2 screenPos = cardOrigin + fragCoord;
  vec2 refracted = screenPos - lensShift;

  // Prismatic RGB chromatic dispersion + creamy 9-tap optical glass blur
  float disp = 2.8 + r2 * 3.0;
  float blurStep = 6.2;
  float diag = blurStep * 0.7071;

  vec3 colCenter = vec3(
    sampleBg(refracted - radialDir * disp).r,
    sampleBg(refracted).g,
    sampleBg(refracted + radialDir * disp).b
  );
  vec3 colSoft = (
    colCenter * 2.0 +
    sampleBg(refracted + vec2(blurStep, 0.0)) +
    sampleBg(refracted - vec2(blurStep, 0.0)) +
    sampleBg(refracted + vec2(0.0, blurStep)) +
    sampleBg(refracted - vec2(0.0, blurStep)) +
    sampleBg(refracted + vec2(diag, diag)) +
    sampleBg(refracted + vec2(-diag, diag)) +
    sampleBg(refracted + vec2(diag, -diag)) +
    sampleBg(refracted + vec2(-diag, -diag))
  ) / 10.0;

  // Crystal-clear optical glass body (preserves rich background colors through the glass)
  vec3 glassCol = mix(colSoft * 1.06, vec3(1.0), clamp(tintAlpha, 0.0, 0.90));
  float sheen = smoothstep(0.95, -0.55, normP.y) * 0.08 + smoothstep(-0.1, 1.0, normP.y) * 0.12;
  glassCol += vec3(0.86, 0.95, 1.0) * sheen;

  return half4(clamp(glassCol, 0.0, 1.0), 1.0);
}
`);

/**
 * Liquid Glass Clock Refraction Shader (Photo / Album Art Wallpaper):
 * Samples the live HD album cover or custom gallery wallpaper in exact screen space,
 * refracting & optically blurring it inside the giant clock numerals.
 */
export const LIQUID_GLASS_CLOCK_PHOTO_EFFECT = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform vec2 imageSize;
uniform vec2 cardSize;
uniform vec2 cardOrigin;
uniform vec2 screenSize;
uniform float tintAlpha;
uniform float heroMode;
uniform vec4 heroRect;

vec2 coverUvToPx(vec2 screenPos) {
  vec2 uv = screenPos / max(screenSize, vec2(1.0));
  float screenAspect = screenSize.x / max(screenSize.y, 1.0);
  float imgAspect = imageSize.x / max(imageSize.y, 1.0);
  vec2 scaledUv = uv;
  if (imgAspect > screenAspect) {
    float scale = screenAspect / imgAspect;
    scaledUv.x = (uv.x - 0.5) * scale + 0.5;
  } else {
    float scale = imgAspect / screenAspect;
    scaledUv.y = (uv.y - 0.5) * scale + 0.5;
  }
  return clamp(scaledUv, vec2(0.0), vec2(1.0)) * imageSize;
}

vec3 samplePhoto(vec2 screenPos) {
  vec2 coverPx = coverUvToPx(screenPos);
  if (heroMode < 0.5) {
    return image.eval(coverPx).rgb;
  }

  float bOff = 28.0;
  vec3 bleedCol = (
    image.eval(coverPx).rgb +
    image.eval(coverUvToPx(screenPos + vec2(bOff, 0.0))).rgb +
    image.eval(coverUvToPx(screenPos - vec2(bOff, 0.0))).rgb +
    image.eval(coverUvToPx(screenPos + vec2(0.0, bOff))).rgb +
    image.eval(coverUvToPx(screenPos - vec2(0.0, bOff))).rgb
  ) * 0.2;

  vec2 hUv = (screenPos - heroRect.xy) / max(heroRect.zw, vec2(1.0));
  float vy = smoothstep(0.0, 0.16, hUv.y) * (1.0 - smoothstep(0.84, 1.0, hUv.y));
  float vx = heroRect.x > 2.0
    ? smoothstep(0.0, 0.14, hUv.x) * (1.0 - smoothstep(0.86, 1.0, hUv.x))
    : step(0.0, hUv.x) * step(hUv.x, 1.0);
  float heroMask = clamp(vx * vy, 0.0, 1.0);

  vec2 heroPx = clamp(hUv, vec2(0.0), vec2(1.0)) * imageSize;
  vec3 heroCol = image.eval(heroPx).rgb;
  vec3 col = mix(bleedCol, heroCol, heroMask);

  float sy = clamp(screenPos.y / max(screenSize.y, 1.0), 0.0, 1.0);
  float scrim = sy < 0.45
    ? mix(0.20, 0.02, sy / 0.45)
    : mix(0.02, 0.40, (sy - 0.45) / 0.55);
  return col * (1.0 - scrim);
}

half4 main(vec2 fragCoord) {
  vec2 halfSize = max(cardSize * 0.5, vec2(1.0));
  vec2 normP = (fragCoord - halfSize) / halfSize;
  float r2 = clamp(dot(normP, normP), 0.0, 1.4);

  vec2 radialDir = normalize(normP + vec2(0.0001));
  vec2 lensShift = normP * (10.0 + 14.0 * r2) + vec2(sin(normP.y * 5.0) * 4.0, cos(normP.x * 4.5) * 3.0);
  vec2 screenPos = cardOrigin + fragCoord;
  vec2 refracted = screenPos - lensShift;

  float disp = 2.8 + r2 * 3.0;
  float blurStep = 6.2;
  float diag = blurStep * 0.7071;

  vec3 colCenter = vec3(
    samplePhoto(refracted - radialDir * disp).r,
    samplePhoto(refracted).g,
    samplePhoto(refracted + radialDir * disp).b
  );
  vec3 colSoft = (
    colCenter * 2.0 +
    samplePhoto(refracted + vec2(blurStep, 0.0)) +
    samplePhoto(refracted - vec2(blurStep, 0.0)) +
    samplePhoto(refracted + vec2(0.0, blurStep)) +
    samplePhoto(refracted - vec2(0.0, blurStep)) +
    samplePhoto(refracted + vec2(diag, diag)) +
    samplePhoto(refracted + vec2(-diag, diag)) +
    samplePhoto(refracted + vec2(diag, -diag)) +
    samplePhoto(refracted + vec2(-diag, -diag))
  ) / 10.0;

  vec3 glassCol = mix(colSoft * 1.06, vec3(1.0), clamp(tintAlpha, 0.0, 0.90));
  float sheen = smoothstep(0.95, -0.55, normP.y) * 0.08 + smoothstep(-0.1, 1.0, normP.y) * 0.12;
  glassCol += vec3(0.86, 0.95, 1.0) * sheen;

  return half4(clamp(glassCol, 0.0, 1.0), 1.0);
}
`);

export function backdropModeToPresetIndex(mode: string): number {
  switch (mode) {
    case 'warm-taupe':
      return 1;
    case 'sunset-glass':
      return 2;
    case 'aurora-mist':
      return 3;
    case 'liquid-ocean':
    default:
      return 0;
  }
}
