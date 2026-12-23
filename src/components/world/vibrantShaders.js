import { BackSide, CanvasTexture, Mesh, SRGBColorSpace, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

export function createVibrantUniforms() {
  return {
    uTime: { value: 0 },
    uDaylight: { value: 1 },
    uSunDir: { value: new Vector3(-0.52, 0.56, 0.64).normalize() },
    uMoonDir: { value: new Vector3(0.45, 0.58, -0.68).normalize() },
    uSplashCenter: { value: new Vector3(0, -10, 0) },
    uSplashStart: { value: -100 },
    uWakeCenter: { value: new Vector3(0, -10, 0) },
    uWake: { value: 0 },
  };
}

export function createVibrantSkyDome(shared) {
  const geometry = new SphereGeometry(185, 32, 20);
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uDaylight: shared.uDaylight,
      uSunDir: shared.uSunDir,
      uMoonDir: shared.uMoonDir,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uDaylight;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      varying vec3 vDir;

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, -0.25, 1.0);
        float up = clamp(h, 0.0, 1.0);

        // Day Vibrant Visuals gradient in linear RGB (tonemapping + colorspace_fragment encode to sRGB)
        vec3 dayZenith = vec3(0.035, 0.165, 0.680);
        vec3 dayMid = vec3(0.115, 0.360, 0.860);
        vec3 dayHorizon = vec3(0.360, 0.640, 0.960);
        vec3 dayWarm = vec3(0.960, 0.560, 0.240);

        float horizonCurve = pow(1.0 - up, 2.6);
        vec3 dayCol = mix(dayMid, dayZenith, smoothstep(0.12, 0.86, up));
        dayCol = mix(dayCol, dayHorizon, horizonCurve);

        float sunAlign = max(dot(dir, normalize(uSunDir)), 0.0);
        dayCol = mix(dayCol, dayWarm, horizonCurve * pow(sunAlign, 1.6) * 0.68);
        // Mie sun glow halo
        dayCol += vec3(1.0, 0.78, 0.42) * (pow(sunAlign, 16.0) * 0.24 + pow(sunAlign, 96.0) * 0.55);

        // Night cozy sky gradient (linear RGB)
        vec3 nightZenith = vec3(0.004, 0.009, 0.035);
        vec3 nightHorizon = vec3(0.022, 0.048, 0.130);
        vec3 nightCol = mix(nightZenith, nightHorizon, pow(1.0 - up, 2.2));
        float moonAlign = max(dot(dir, normalize(uMoonDir)), 0.0);
        nightCol += vec3(0.28, 0.44, 0.85) * (pow(moonAlign, 20.0) * 0.14 + pow(moonAlign, 95.0) * 0.30);

        vec3 sky = mix(nightCol, dayCol, uDaylight);

        // Smooth lower sky below island horizon so overview camera sees rich sky blue
        if (h < 0.0) {
          vec3 abyss = mix(vec3(0.008, 0.016, 0.052), vec3(0.145, 0.390, 0.840), uDaylight);
          sky = mix(sky, abyss, 1.0 - smoothstep(-0.24, 0.0, h));
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}

export function applyVibrantBlockShader(
  mat,
  shared,
  { anchorTop = false, sheen = 0.12, foliageSway = 0.0, subsurface = 0.0 } = {}
) {
  // Per-material values live in uniforms so every block material shares one program.
  // The generated GLSL below must stay byte-identical for every material.
  const own = {
    uSheen: { value: sheen * 1.35 },
    uSway: { value: foliageSway },
    uSubsurface: { value: subsurface },
    uAnchorTop: { value: anchorTop ? 1 : 0 },
  };
  mat.customProgramCacheKey = () => 'vibrant-block-v2';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uDaylight = shared.uDaylight;
    shader.uniforms.uSunDir = shared.uSunDir;
    Object.assign(shader.uniforms, own);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSway;
        uniform float uAnchorTop;
        varying vec3 vVibWorldPos;
        varying vec3 vVibWorldNormal;`
      )
      .replace(
        '#include <uv_vertex>',
        `
          #include <uv_vertex>
          #if defined( USE_MAP ) && defined( USE_INSTANCING )
            float _vx = length( instanceMatrix[0].xyz );
            float _vy = length( instanceMatrix[1].xyz );
            float _vz = length( instanceMatrix[2].xyz );
            vec2 _vTile = abs( normal.y ) > 0.5
              ? vec2( _vx, _vz )
              : ( abs( normal.x ) > 0.5 ? vec2( _vz, _vy ) : vec2( _vx, _vy ) );
            vMapUv = mix( vMapUv * _vTile, vec2( vMapUv.x * _vTile.x, 1.0 - ( 1.0 - vMapUv.y ) * _vTile.y ), uAnchorTop );
          #endif
          `
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 _wPos = vec4( transformed, 1.0 );
        vec3 _wNorm = normal;
        #ifdef USE_INSTANCING
          _wPos = instanceMatrix * _wPos;
          _wNorm = mat3( instanceMatrix ) * _wNorm;
        #endif
        _wPos = modelMatrix * _wPos;
        _wNorm = normalize( mat3( modelMatrix ) * _wNorm );
        if ( uSway > 0.0 ) {
          float _rustle = sin( uTime * 1.55 + _wPos.x * 0.65 + _wPos.z * 0.55 + _wPos.y * 0.4 ) * uSway;
          transformed.x += _rustle;
          transformed.z += _rustle * 0.7;
          _wPos.x += _rustle;
          _wPos.z += _rustle * 0.7;
        }
        vVibWorldPos = _wPos.xyz;
        vVibWorldNormal = _wNorm;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform vec3 uSunDir;
        uniform float uSheen;
        uniform float uSubsurface;
        varying vec3 vVibWorldPos;
        varying vec3 vVibWorldNormal;`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
        vec3 _wn = normalize( vVibWorldNormal );
        vec3 _viewDir = normalize( cameraPosition - vVibWorldPos );

        // Minecraft directional face contrast + subtle ground contact AO
        float _faceShade = _wn.y > 0.5 ? 1.02 : ( _wn.y < -0.5 ? 0.80 : ( abs( _wn.z ) > 0.5 ? 0.95 : 0.89 ) );
        float _groundAo = abs( _wn.y ) < 0.45
          ? mix( 0.92, 1.0, smoothstep( 0.0, 0.55, vVibWorldPos.y ) )
          : 1.0;
        outgoingLight *= _faceShade * _groundAo;

        // Warm golden bounce light near sunlit ground
        float _warmBounce = ( 1.0 - abs( _wn.y ) ) * ( 1.0 - smoothstep( 0.0, 1.6, vVibWorldPos.y ) ) * uDaylight;
        outgoingLight += diffuseColor.rgb * vec3( 0.16, 0.11, 0.05 ) * _warmBounce;

        vec3 _halfV = normalize( normalize( uSunDir ) + _viewDir );
        float _spec = pow( max( dot( _wn, _halfV ), 0.0 ), 26.0 );
        float _luma = dot( diffuseColor.rgb, vec3( 0.333 ) );
        outgoingLight += vec3( 1.0, 0.93, 0.76 ) * _spec * _luma * uSheen * ( 0.2 + 0.8 * uDaylight );

        if ( uSubsurface > 0.0 ) {
          float _backLit = pow( max( dot( -_viewDir, normalize( uSunDir ) ), 0.0 ), 3.0 );
          float _topRim = smoothstep( -0.2, 0.9, _wn.y ) * 0.4 + 0.6;
          outgoingLight += diffuseColor.rgb * vec3( 0.52, 0.44, 0.28 ) * _backLit * _topRim * uSubsurface * uDaylight;
        }
        // Vibrant Visuals style bounce-light floor: shadows stay readable, never crushed to black
        vec3 _giFloor = diffuseColor.rgb * mix( vec3( 0.32, 0.35, 0.45 ), vec3( 0.60, 0.60, 0.55 ), uDaylight );
        outgoingLight = max( outgoingLight, _giFloor );`
      );
  };
  return mat;
}

export function applyFloraSwayShader(mat, shared, { sway = 0.09 } = {}) {
  // Per-material sway lives in uniforms so every swaying flora material shares one program.
  const own = { uSway: { value: sway }, uGust: { value: sway * 0.45 } };
  mat.customProgramCacheKey = () => 'vibrant-flora-v2';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uDaylight = shared.uDaylight;
    shader.uniforms.uSunDir = shared.uSunDir;
    Object.assign(shader.uniforms, own);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSway;
        uniform float uGust;
        varying vec3 vFloraWorldPos;
        varying float vTipFactor;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float _tip = clamp( uv.y, 0.0, 1.0 );
        vTipFactor = _tip;
        vec4 _rootWorld = vec4( 0.0, 0.0, 0.0, 1.0 );
        #ifdef USE_INSTANCING
          _rootWorld = instanceMatrix * _rootWorld;
        #endif
        _rootWorld = modelMatrix * _rootWorld;
        float _wind = sin( uTime * 2.15 + _rootWorld.x * 0.75 + _rootWorld.z * 0.6 ) * uSway * ( _tip * _tip );
        float _gust = cos( uTime * 1.35 + _rootWorld.x * 0.4 - _rootWorld.z * 0.5 ) * uGust * ( _tip * _tip );
        transformed.x += _wind;
        transformed.z += _gust;
        vec4 _fWorld = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          _fWorld = instanceMatrix * _fWorld;
        #endif
        vFloraWorldPos = ( modelMatrix * _fWorld ).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform vec3 uSunDir;
        varying vec3 vFloraWorldPos;
        varying float vTipFactor;`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
        // Soft root ambient occlusion + warm backlit sunlight translucency on grass/flower tips
        outgoingLight *= mix( 0.88, 1.06, vTipFactor );
        vec3 _fView = normalize( cameraPosition - vFloraWorldPos );
        float _fTrans = pow( max( dot( -_fView, normalize( uSunDir ) ), 0.0 ), 2.4 );
        outgoingLight += diffuseColor.rgb * vec3( 0.48, 0.45, 0.22 ) * _fTrans * vTipFactor * uDaylight;
        outgoingLight = max( outgoingLight, diffuseColor.rgb * mix( vec3( 0.34, 0.37, 0.46 ), vec3( 0.62, 0.62, 0.56 ), uDaylight ) );`
      );
  };
  return mat;
}

export function createVibrantWaterMaterial(shared) {
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: shared.uTime,
      uDaylight: shared.uDaylight,
      uSunDir: shared.uSunDir,
      uMoonDir: shared.uMoonDir,
      uSplashCenter: shared.uSplashCenter,
      uSplashStart: shared.uSplashStart,
      uWakeCenter: shared.uWakeCenter,
      uWake: shared.uWake,
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;

      void main() {
        vec4 wPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        wPos = modelMatrix * wPos;
        wPos.y += sin(uTime * 2.1 + wPos.x * 1.8 + wPos.z * 1.5) * 0.014;
        vWorldPos = wPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * wPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDaylight;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSplashCenter;
      uniform float uSplashStart;
      uniform vec3 uWakeCenter;
      uniform float uWake;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        // Snap world coordinates to 16x16 Minecraft pixel grid!
        vec2 pix = floor(vWorldPos.xz * 16.0) / 16.0;
        float t = uTime;

        float w1 = sin(pix.x * 2.4 + pix.y * 1.2 + t * 1.6);
        float w2 = sin(pix.x * 1.1 - pix.y * 2.8 + t * 1.25 + w1 * 0.65);
        float w3 = sin((pix.x + pix.y) * 3.4 - t * 1.9) * 0.35;
        float ripple = (w1 * 0.45 + w2 * 0.45 + w3);
        float cellVar = (hash21(pix) - 0.5) * 0.14;

        vec3 dayDeep = vec3(0.022, 0.175, 0.520);
        vec3 dayShallow = vec3(0.065, 0.380, 0.780);
        vec3 nightDeep = vec3(0.008, 0.036, 0.115);
        vec3 nightShallow = vec3(0.024, 0.088, 0.220);

        vec3 baseDeep = mix(nightDeep, dayDeep, uDaylight);
        vec3 baseShallow = mix(nightShallow, dayShallow, uDaylight);
        vec3 col = mix(baseDeep, baseShallow, smoothstep(-0.75, 0.75, ripple + cellVar));

        // Subtle pixel-stepped water shimmer bands (no polka-dot blobs)
        float crest = smoothstep(0.62, 0.88, ripple + cellVar * 0.5);
        col += mix(vec3(0.02, 0.05, 0.12), vec3(0.09, 0.18, 0.28), uDaylight) * crest;

        // Fresnel sky reflection & Vibrant Visuals blocky sun/moon specular sparkle
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 waterNormal = normalize(vec3(w1 * 0.09, 1.0, w2 * 0.09));
        float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 3.2);
        vec3 skyRefl = mix(vec3(0.03, 0.07, 0.18), vec3(0.26, 0.54, 0.92), uDaylight);
        col = mix(col, skyRefl, fresnel * 0.45);

        vec3 lightDir = normalize(mix(uMoonDir, uSunDir, step(0.35, uDaylight)));
        vec3 halfV = normalize(lightDir + viewDir);
        float spec = pow(max(dot(waterNormal, halfV), 0.0), 42.0);
        float glintCell = hash21(pix + floor(t * 2.5) * 0.07);
        vec3 specCol = mix(vec3(0.35, 0.55, 0.90), vec3(1.0, 0.88, 0.58), uDaylight);
        col += specCol * (spec * 1.15 + step(0.965, glintCell * (0.5 + 0.5 * ripple)) * 0.22 * uDaylight);

        // Interactive pixel ripples: expanding splash rings + swimming wake around the player
        float sd = length(pix - uSplashCenter.xz);
        float sAge = uTime - uSplashStart;
        float splashRing = 0.0;
        if (sAge >= 0.0 && sAge < 2.4) {
          for (int k = 0; k < 2; k++) {
            float r = sAge * 1.9 - float(k) * 0.45;
            if (r > 0.0) splashRing += (1.0 - smoothstep(0.0, 0.085, abs(sd - r))) * exp(-sAge * 1.4);
          }
        }
        float wd = length(pix - uWakeCenter.xz);
        float wakeRing = (1.0 - smoothstep(0.0, 0.08, abs(wd - (0.35 + fract(uTime * 1.2) * 1.1))))
          * uWake * (1.0 - smoothstep(0.5, 1.5, wd));
        col += mix(vec3(0.10, 0.16, 0.26), vec3(0.42, 0.62, 0.86), uDaylight) * clamp(splashRing * 0.9 + wakeRing * 0.6, 0.0, 1.0);

        gl_FragColor = vec4(col, 0.84);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return mat;
}

export function createWaterfallMaterial(shared) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uDaylight: shared.uDaylight },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 w = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w;
        vWorldPos = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDaylight;
      varying vec3 vWorldPos;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        // Pixel streaks scrolling downward like flowing Minecraft water
        vec2 cell = floor(vec2((vWorldPos.x + vWorldPos.z) * 16.0, (vWorldPos.y + uTime * 1.8) * 16.0));
        float n = h(vec2(cell.x, floor(cell.y / 3.0)));
        vec3 deep = mix(vec3(0.01, 0.04, 0.12), vec3(0.03, 0.22, 0.62), uDaylight);
        vec3 light = mix(vec3(0.06, 0.14, 0.28), vec3(0.30, 0.58, 0.95), uDaylight);
        vec3 col = mix(deep, light, step(0.62, n));
        if (n > 0.9) col += mix(vec3(0.10), vec3(0.40, 0.50, 0.55), uDaylight);
        gl_FragColor = vec4(col, 0.82);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createGlowHaloTexture(textures) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 240, 180, 0.85)');
  grad.addColorStop(0.32, 'rgba(255, 196, 98, 0.42)');
  grad.addColorStop(0.68, 'rgba(255, 150, 56, 0.12)');
  grad.addColorStop(1, 'rgba(255, 130, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  if (textures) textures.add(texture);
  return texture;
}
