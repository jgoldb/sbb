// Contact-hardening sun shadows and "how much of this pixel is ambient light", both done by
// patching three's shader chunks once, before anything compiles.
//
// SHADOWS. three's stock PCF has a fixed blur in texels, so a shadow is equally soft at the foot
// of a post and ten metres away. Here every directional light gets PCSS: look for blockers, measure how far
// they are above the receiver in metres, and blur by exactly what a light of that apparent size would give.
//   light.shadow.radius   = apparent size of the light, 1 = the real sun (0.53 degrees), 2 to 4 = sun through haze.
//   light.shadow.mapSize  sets the sample count too (1024: 8, 2048: 12, 4096: 20).
//   light.shadow.bias     leave at 0. Each texel is compared with the receiver's own plane at that
//                         texel, so slopes and tilting floors do not need a bias to stay clean.
//   light.shadow.normalBias  0.01 to 0.02 is enough.
// It needs raw depth from the map, hence renderer.shadowMap.type = BasicShadowMap (createPipeline sets it).
// Under any other shadow type the patch steps aside and the stock code runs.
//
// AMBIENT SHARE. Ambient occlusion must darken sky light only, never sunlight, sky, fog or glass.
// While the pipeline draws the scene, lit opaque built-in materials write 1 - (ambient share of their
// colour) into alpha. Everything else writes alpha 1 as usual and is therefore left alone, glass
// blended on top pushes alpha back towards 1 by itself, and so does fog. Outside the pipeline
// (bakes, PMREM, reflections) the switch is off and alpha is untouched.
import { Material, ShaderChunk, ShaderLib, Vector3, Matrix4 } from 'three';

/** Shared by reference with every built-in material: x = 1 while the pipeline draws the scene, y = brightest value written. */
export const frameUniform = new Float32Array([0, 1e4, 0, 0]);

const PCSS = /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_BASIC )

	#define SBB_PCSS
	uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];

	vec2 sbbDisk( float i, float n, float phi ) {
		float a = i * 2.399963229728653 + phi;
		return vec2( cos( a ), sin( a ) ) * sqrt( ( i + 0.5 ) / n );
	}

	float getSunShadowPCSS( sampler2D map, vec2 size, float intensity, float bias, float radius, vec4 coord, mat4 M ) {

		vec3 p = coord.xyz / coord.w;

		// Plane of the receiver in shadow space. Derivatives of a varying are constant over a
		// triangle, so this has no trouble at silhouettes. Must run before any branch.
		vec3 dx = dFdx( p ), dy = dFdy( p );
		vec2 edge = min( p.xy, 1.0 - p.xy );
		float inside = min( edge.x, edge.y );
		if ( inside <= 0.0 || p.z >= 1.0 || intensity <= 0.0 ) return 1.0;

		float uvPerM = length( vec3( M[ 0 ][ 0 ], M[ 1 ][ 0 ], M[ 2 ][ 0 ] ) );
		float vPerM = length( vec3( M[ 0 ][ 1 ], M[ 1 ][ 1 ], M[ 2 ][ 1 ] ) );
		float zPerM = length( vec3( M[ 0 ][ 2 ], M[ 1 ][ 2 ], M[ 2 ][ 2 ] ) );
		vec2 perM = vec2( uvPerM, vPerM );
		float texelM = 1.0 / ( size.x * uvPerM );

		float det = dx.x * dy.y - dx.y * dy.x;
		vec2 grad = abs( det ) > 1e-16 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
		// steeper than about 80 degrees the plane is noise, and the surface is barely lit anyway
		vec2 slope = grad * perM / zPerM;
		slope *= min( 1.0, 6.0 / max( length( slope ), 1e-5 ) );
		grad = slope * zPerM / perM;

		float zr = p.z + bias - ( 0.003 + texelM * ( 0.15 + 0.1 * length( slope ) ) ) * zPerM;

		float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.283185307;
		float halfAngle = 0.00465 * clamp( radius, 0.25, 12.0 );
		float taps = size.x >= 4000.0 ? 20.0 : size.x >= 2000.0 ? 12.0 : 8.0;

		// 1. who is in the way, and how far up. Rings are evenly spaced from the centre out, so a thin pole
		// right over the point cannot slip between samples. A blocker only counts if the light's
		// cone is that wide at its height: things beside the point do not blur what is above it.
		float searchM = clamp( halfAngle * p.z / zPerM, texelM * 2.2, 0.6 );
		float hits = 0.0, above = 0.0, blocked = 0.0;
		for ( float i = 0.0; i < taps; i ++ ) {
			float r = i / taps * searchM, a = i * 2.399963229728653 + phi;
			ivec2 t = clamp( ivec2( ( p.xy + vec2( cos( a ), sin( a ) ) * r * perM ) * size ), ivec2( 0 ), ivec2( size ) - 1 );
			vec2 at = ( vec2( t ) + 0.5 ) / size - p.xy;
			float gap = ( zr + dot( grad, at ) - texelFetch( map, t, 0 ).r ) / zPerM;
			if ( gap > 0.0 ) {
				blocked ++;
				if ( gap * halfAngle + texelM * 2.0 >= r ) { hits ++; above += gap; }
			}
		}
		if ( blocked == 0.0 ) return 1.0;

		// 2. penumbra from real distances, never thinner than the map can show smoothly
		float blurM = clamp( halfAngle * above / max( hits, 1.0 ), texelM * 1.7, searchM );
		float lit = 0.0;
		if ( blocked < taps ) {
			for ( float i = 0.0; i < taps; i ++ ) {
				// bilinear comparison: four texels, each against the plane at its own centre
				vec2 q = ( p.xy + sbbDisk( i, taps, phi + 1.7 ) * blurM * perM ) * size - 0.5;
				vec2 f = fract( q );
				ivec2 t = ivec2( floor( q ) ), top = ivec2( size ) - 2;
				t = clamp( t, ivec2( 0 ), top );
				float z0 = zr + dot( grad, ( vec2( t ) + 0.5 ) / size - p.xy );
				vec2 g = grad / size;
				vec4 c = vec4( texelFetch( map, t, 0 ).r, texelFetch( map, t + ivec2( 1, 0 ), 0 ).r, texelFetch( map, t + ivec2( 0, 1 ), 0 ).r, texelFetch( map, t + 1, 0 ).r );
				c = step( vec4( z0, z0 + g.x, z0 + g.y, z0 + g.x + g.y ), c );
				lit += mix( mix( c.x, c.y, f.x ), mix( c.z, c.w, f.x ), f.y );
			}
			lit /= taps;
		}

		// the map ends somewhere: let shadows thin out there instead of stopping at a line
		lit = mix( 1.0, lit, smoothstep( 0.0, 0.06, inside ) * ( 1.0 - smoothstep( 0.97, 1.0, p.z ) ) );
		return mix( 1.0, lit, intensity );

	}

#endif
`;

// The same plane test as above with a small fixed blur, for spot lights.
const SPOT = /* glsl */`
				vec3 sbbX = dFdx( shadowCoord.xyz ), sbbY = dFdy( shadowCoord.xyz );
				float sbbDet = sbbX.x * sbbY.y - sbbX.y * sbbY.x;
				vec2 sbbG = abs( sbbDet ) > 1e-16 ? clamp( vec2( sbbY.y * sbbX.z - sbbX.y * sbbY.z, sbbX.x * sbbY.z - sbbY.x * sbbX.z ) / sbbDet, -4.0, 4.0 ) : vec2( 0.0 );
				float sbbPhi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.283185307;
				shadow = 0.0;
				for ( float i = 0.0; i < 12.0; i ++ ) {
					float a = i * 2.399963229728653 + sbbPhi;
					ivec2 t = clamp( ivec2( shadowCoord.xy * shadowMapSize + vec2( cos( a ), sin( a ) ) * sqrt( ( i + 0.5 ) / 12.0 ) * ( shadowRadius + 0.7 ) ), ivec2( 0 ), ivec2( shadowMapSize ) - 1 );
					vec2 at = ( vec2( t ) + 0.5 ) / shadowMapSize - shadowCoord.xy;
					shadow += step( shadowCoord.z - 0.0002 + dot( sbbG, at ), texelFetch( shadowMap, t, 0 ).r );
				}
				shadow /= 12.0;
`;

const OPAQUE = /* glsl */`
#ifdef OPAQUE
	diffuseColor.a = 1.0;
#endif

#if defined( USE_TRANSMISSION ) && ! defined( OPAQUE )
	// while the pipeline draws, the picture behind the glass carries the ambient share in alpha: not a coverage
	if ( sbbFrame.x < 0.5 ) diffuseColor.a *= material.transmissionAlpha;
#endif

#if defined( OPAQUE ) && ! defined( USE_TRANSMISSION ) && ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) )
	if ( sbbFrame.x > 0.5 ) {
		const vec3 sbbLum = vec3( 0.2126, 0.7152, 0.0722 );
		#ifdef STANDARD
			// a mirror sees past nearby corners, a rough surface does not
			float sbbSpec = mix( 0.3, 1.0, material.roughness );
		#else
			float sbbSpec = 0.0;
		#endif
		float sbbAmbient = dot( reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular * sbbSpec, sbbLum );
		diffuseColor.a = 1.0 - saturate( sbbAmbient / max( dot( outgoingLight, sbbLum ), 1e-5 ) );
	}
#endif

// one absurd pixel would otherwise bloom over the whole screen
gl_FragColor = vec4( sbbFrame.x > 0.5 ? min( outgoingLight, vec3( sbbFrame.y ) ) : outgoingLight, diffuseColor.a );
`;

const FOG_ALPHA = /* glsl */`
	#ifdef OPAQUE
		if ( sbbFrame.x > 0.5 ) gl_FragColor.a = mix( gl_FragColor.a, 1.0, fogFactor );
	#endif
`;

let installed = false;

/** Patches three's shader chunks. Idempotent; must run before any material compiles. createPipeline calls it. */
export function installSoftShadows() {
  if (installed) return;
  installed = true;
  const swap = (chunk, from, to) => {
    if (typeof from === 'string' ? !ShaderChunk[chunk].includes(from) : !from.test(ShaderChunk[chunk])) { console.warn(`installSoftShadows: ${chunk} has changed in this version of three; patch skipped`); return; }
    ShaderChunk[chunk] = ShaderChunk[chunk].replace(from, to);
  };

  ShaderChunk.common = `#define SBB_FRAME\nuniform vec4 sbbFrame;\n${ShaderChunk.common}`;
  ShaderChunk.shadowmap_pars_fragment += PCSS;
  const call = (l) => `getShadow( directionalShadowMap[ i ], ${l}.shadowMapSize, ${l}.shadowIntensity, ${l}.shadowBias, ${l}.shadowRadius, vDirectionalShadowCoord[ i ] )`;
  const pcss = (l) => call(l).replace('getShadow(', 'getSunShadowPCSS(').replace('vDirectionalShadowCoord[ i ] )', 'vDirectionalShadowCoord[ i ], directionalShadowMatrix[ i ] )');
  // Macro rather than #ifdef: the call sits inside an unrolled loop and inside a ternary.
  ShaderChunk.shadowmap_pars_fragment += /* glsl */`
#ifdef SBB_PCSS
	#define SBB_DIR_SHADOW( map, size, k, b, r, c, m ) getSunShadowPCSS( map, size, k, b, r, c, m )
#else
	#define SBB_DIR_SHADOW( map, size, k, b, r, c, m ) getShadow( map, size, k, b, r, c )
#endif
`;
  // Spot and point lights keep three's plain lookup, but it relied on back-face casting to avoid acne.
  swap('shadowmap_pars_fragment', /float depth = texture2D\( shadowMap, shadowCoord\.xy \)\.r;[\s\S]*?#endif/, SPOT);
  swap('shadowmap_pars_fragment', /float dp = \( shadowCameraFar \* \( viewSpaceZ - shadowCameraNear \) \) \/ \( viewSpaceZ \* \( shadowCameraFar - shadowCameraNear \) \);/, `
			viewSpaceZ = max( shadowCameraNear, viewSpaceZ - 0.015 - viewSpaceZ * 5.0 / shadowMapSize.x );
			$&`);
  for (const [chunk, l] of [['lights_fragment_begin', 'directionalLightShadow'], ['shadowmask_pars_fragment', 'directionalLight']]) swap(chunk, call(l), pcss(l).replace('getSunShadowPCSS(', 'SBB_DIR_SHADOW('));

  // Custom shaders may use these chunks without <common>; then keep the originals' behaviour.
  ShaderChunk.opaque_fragment = `#ifdef SBB_FRAME\n${OPAQUE}\n#else\n${ShaderChunk.opaque_fragment}\n#endif\n`;
  swap('fog_fragment', 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#ifdef SBB_FRAME\n${FOG_ALPHA}\n#endif\n`);

  // three draws back faces into the shadow map to hide acne. A box standing on a floor then casts
  // from its underside, level with the floor, and a line of light leaks out along its foot. The
  // plane test needs no such trick, so materials that do not say otherwise cast with the side they show.
  Object.defineProperty(Material.prototype, 'shadowSide', {
    configurable: true,
    get() { return this._shadowSide ?? this.side; },
    set(v) { this._shadowSide = v; },
  });

  // A Float32Array survives UniformsUtils.clone by reference, so one write reaches every material.
  for (const k in ShaderLib) ShaderLib[k].uniforms.sbbFrame = { value: frameUniform };
}

export const SHADOW_MAP_SIZE = { low: 1024, medium: 2048, high: 4096, ultra: 4096 };

/** Sensible settings for a sun: `extent` = half the width of the shadowed square in metres. */
export function tuneSunShadow(light, quality = 'high', { extent = 32, near = 1, far = 220, radius = 2.5 } = {}) {
  const s = light.shadow, n = SHADOW_MAP_SIZE[quality] ?? 4096, c = s.camera;
  light.castShadow = true;
  if (s.map && s.mapSize.x !== n) { s.map.depthTexture?.dispose(); s.map.dispose(); s.map = null; }
  s.mapSize.set(n, n);
  s.radius = radius; s.bias = 0; s.normalBias = 0.01;
  c.left = c.bottom = -extent; c.right = c.top = extent; c.near = near; c.far = far;
  c.updateProjectionMatrix();
}

const _m = new Matrix4(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _o = new Vector3(), _up = new Vector3(0, 1, 0), _side = new Vector3(0, 0, 1);
/**
 * Moves the sun so its shadow square is centred on `focus`, in whole texels, so that
 * shadow edges do not crawl as the ball rolls. `dir` = unit vector towards the sun.
 */
export function followSun(light, focus, dir, distance = 110) {
  const c = light.shadow.camera, tx = (c.right - c.left) / light.shadow.mapSize.x, ty = (c.top - c.bottom) / light.shadow.mapSize.y;
  // the same basis LightShadow.updateMatrices builds with lookAt
  _m.lookAt(dir, _o.set(0, 0, 0), Math.abs(dir.y) > 0.9999 ? _side : _up).extractBasis(_x, _y, _z);
  const a = Math.round(focus.dot(_x) / tx) * tx, b = Math.round(focus.dot(_y) / ty) * ty, d = focus.dot(_z);
  light.target.position.set(0, 0, 0).addScaledVector(_x, a).addScaledVector(_y, b).addScaledVector(_z, d);
  light.position.copy(light.target.position).addScaledVector(dir, distance);
  light.target.updateMatrixWorld();
  light.updateMatrixWorld();
}
