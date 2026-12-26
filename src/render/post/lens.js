// Depth of field for cutscenes and menus, and a small camera motion blur. Neither runs in normal play:
// the pipeline only calls this when aperture or motionBlur is above zero.
//
// 1. half resolution: colour with ambient occlusion already applied, plus signed blur size (behind focus > 0)
// 2. largest foreground blur per 8 x 8 tile, spread to neighbours, so that a soft foreground can bleed over sharp things
// 3. one gather on a golden-angle disc writes two layers: background and foreground, kept apart so
//    that a sharp subject does not smear into the blur behind it
// 4. small fill blur, then the full resolution composite
import { Matrix4, Vector2 } from 'three';
import { LINEAR_DEPTH, passMaterial, postTarget } from './fsq.js';
import { AO_UPSAMPLE } from './ao.js';

const COC = /* glsl */`
uniform float uAperture, uFocus, uMaxCoc; // uMaxCoc: radius limit, half-res pixels
uniform float uHalfH;
// Radius of the blur disc in half-res pixels. uAperture = disc diameter at infinity / screen height.
float cocAt( float z ) { return clamp( uAperture * uHalfH * 0.5 * ( z - uFocus ) / max( z, 0.05 ), - uMaxCoc, uMaxCoc ); }`;

const PREFILTER = /* glsl */`
precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform float uAO;
in vec2 vUv;
out vec4 o;
${LINEAR_DEPTH}
${COC}
${AO_UPSAMPLE}
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy ) * 2, top = textureSize( tDepth, 0 ) - 1;
	vec4 z4, r4;
	for ( int i = 0; i < 4; i ++ ) { z4[ i ] = linearDepth( texelFetch( tDepth, min( p + ivec2( i & 1, i >> 1 ), top ), 0 ).r ); r4[ i ] = cocAt( z4[ i ] ); }
	float coc = min( min( r4.x, r4.y ), min( r4.z, r4.w ) ); // the nearest surface wins the texel
	vec3 s = vec3( 0.0 );
	float w = 0.0;
	for ( int i = 0; i < 4; i ++ ) {
		// and only that surface's colour goes in, or outlines would carry the sky along with them
		float same = clamp( 1.0 - ( r4[ i ] - coc ) * 0.6, 0.0, 1.0 );
		if ( same <= 0.0 ) continue;
		ivec2 q = min( p + ivec2( i & 1, i >> 1 ), top );
		vec4 c = texelFetch( tColor, q, 0 );
		float k = same / ( 1.0 + max( c.r, max( c.g, c.b ) ) * 0.15 );
		if ( uAO > 0.0 && c.a < 0.995 ) c.rgb *= mix( 1.0, sampleAO( ( vec2( q ) + 0.5 ) / vec2( top + 1 ), z4[ i ] ), uAO * ( 1.0 - c.a ) );
		s += c.rgb * k; w += k;
	}
	o = vec4( min( s / w, vec3( 600.0 ) ), coc );
}`;

const TILE = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
out vec4 o;
void main() {
	float m = 0.0;
	#ifdef GATHER
		ivec2 p = ivec2( gl_FragCoord.xy ) * 8, top = textureSize( tSrc, 0 ) - 1;
		for ( int y = 0; y < 8; y ++ ) for ( int x = 0; x < 8; x ++ ) m = max( m, - texelFetch( tSrc, min( p + ivec2( x, y ), top ), 0 ).a );
	#else
		ivec2 p = ivec2( gl_FragCoord.xy ), top = textureSize( tSrc, 0 ) - 1;
		for ( int y = -REACH; y <= REACH; y ++ ) for ( int x = -REACH; x <= REACH; x ++ ) {
			float r = texelFetch( tSrc, clamp( p + ivec2( x, y ), ivec2( 0 ), top ), 0 ).r;
			// only if that tile's blur can actually get here
			if ( r + 4.0 >= ( length( vec2( x, y ) ) - 1.0 ) * 8.0 ) m = max( m, r );
		}
	#endif
	o = vec4( m, 0.0, 0.0, 1.0 );
}`;

const GATHER = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
uniform sampler2D tTile;
in vec2 vUv;
layout( location = 0 ) out vec4 oBack;
layout( location = 1 ) out vec4 oFront;
void main() {
	vec2 px = 1.0 / vec2( textureSize( tSrc, 0 ) );
	vec4 c = texture( tSrc, vUv );
	float reach = max( texture( tTile, gl_FragCoord.xy / ( 8.0 * vec2( textureSize( tTile, 0 ) ) ) ).r, abs( c.a ) );
	if ( reach < 0.5 ) { oBack = vec4( c.rgb, 0.0 ); oFront = vec4( 0.0 ); return; }
	reach = max( reach, 1.0 );
	float back = max( c.a, 0.0 );
	vec3 bs = c.rgb * 0.5; float bw = 0.5;
	vec3 fs = vec3( 0.0 ); float fw = 0.0, cover = 0.0;
	const float N = float( TAPS );
	if ( c.a < -0.4 ) {
		// next to something very soft the taps are far apart and can miss a slightly soft thin thing
		// altogether, so this pixel vouches for itself by however much the taps fall short
		float own = max( 0.0, 1.0 - N * c.a * c.a / ( reach * reach ) ) * smoothstep( 0.4, 1.4, - c.a );
		fs = c.rgb * own; fw = own; cover = own * N;
	}
	for ( float i = 0.0; i < N; i ++ ) {
		float r = sqrt( ( i + 0.5 ) / N ) * reach, a = i * 2.39996323; // same pattern everywhere: no noise, the fill pass closes the gaps
		vec4 s = textureLod( tSrc, vUv + vec2( cos( a ), sin( a ) ) * r * px, 0.0 );
		// background: a sample reaches us if its own disc is big enough; samples further back than this
		// surface may not spread over it more than its own blur allows
		float sb = s.a > back ? min( s.a, back * 1.6 + 0.5 ) : s.a;
		float wb = clamp( sb - r + 1.0, 0.0, 1.0 ) / max( sb * sb, 1.0 );
		bs += s.rgb * wb; bw += wb;
		// foreground: spreads over everything
		float f = - s.a;
		float wf = clamp( f - r + 1.0, 0.0, 1.0 ) * smoothstep( 0.4, 1.4, f );
		cover += wf * reach * reach / max( f * f, 1.0 );
		wf /= max( f * f, 1.0 );
		fs += s.rgb * wf; fw += wf;
	}
	oBack = vec4( bs / bw, back );
	oFront = vec4( fs / max( fw, 1e-5 ), clamp( cover / N * 1.15, 0.0, 1.0 ) );
}`;

const FILL = /* glsl */`
precision highp float;
uniform sampler2D tTile;
uniform sampler2D tBack;
uniform sampler2D tFront;
in vec2 vUv;
layout( location = 0 ) out vec4 oBack;
layout( location = 1 ) out vec4 oFront;
void main() {
	vec2 px = 1.0 / vec2( textureSize( tBack, 0 ) );
	vec4 b = texture( tBack, vUv ), f = vec4( 0.0 ), s = vec4( 0.0 );
	float w = 0.0, k = b.a * SPACING + 0.001;
	float kf = max( texture( tTile, gl_FragCoord.xy / ( 8.0 * vec2( textureSize( tTile, 0 ) ) ) ).r, 0.5 ) * SPACING + 0.3;
	for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
		vec4 q = texture( tBack, vUv + vec2( x, y ) * k * px );
		float e = clamp( 1.0 - abs( q.a - b.a ) * 0.3, 0.0, 1.0 ) + 1e-3;
		s += q * e; w += e;
		vec4 g = texture( tFront, vUv + vec2( x, y ) * kf * px );
		f += vec4( g.rgb * g.a, g.a );
	}
	oBack = s / w;
	oFront = vec4( f.rgb / max( f.a, 1e-4 ), f.a / 9.0 );
}`;

const COMPOSE = /* glsl */`
precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform sampler2D tBack;
uniform sampler2D tFront;
uniform float uAO, uMotion;
uniform mat4 uReproject; // this frame's clip space -> last frame's
in vec2 vUv;
out vec4 o;
${LINEAR_DEPTH}
${COC}
${AO_UPSAMPLE}
void main() {
	vec4 c = texture( tColor, vUv );
	float d = texture( tDepth, vUv ).r, z = linearDepth( d );
	if ( uAO > 0.0 && c.a < 0.995 ) c.rgb *= mix( 1.0, sampleAO( vUv, z ), uAO * ( 1.0 - c.a ) );
	if ( uMotion > 0.0 ) {
		vec4 was = uReproject * vec4( vec3( vUv, d ) * 2.0 - 1.0, 1.0 );
		vec2 v = ( vUv - ( was.xy / was.w * 0.5 + 0.5 ) ) * uMotion;
		float len = length( v );
		v *= min( 1.0, 0.025 / max( len, 1e-6 ) ); // a hint, never a smear
		if ( len > 0.0006 ) {
			float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
			vec3 s = c.rgb;
			for ( float i = -3.0; i <= 3.0; i ++ ) if ( i != 0.0 ) s += texture( tColor, vUv + v * ( i + j ) / 7.0 ).rgb;
			c.rgb = s / 7.0;
		}
	}
	#ifdef DOF
		float r = cocAt( z );
		vec4 b = texture( tBack, vUv ), f = texture( tFront, vUv );
		c.rgb = mix( c.rgb, b.rgb, smoothstep( 0.35, 1.3, r ) );
		// a pixel that is itself in the foreground must not show its sharp self through its own blur
		c.rgb = mix( c.rgb, f.rgb, max( f.a, smoothstep( 0.5, 1.8, - r ) * step( 1e-3, f.a ) ) );
	#endif
	o = vec4( c.rgb, 1.0 );
}`;

const TAPS = { low: 24, medium: 40, high: 64, ultra: 96 };

export class Lens {
  constructor() {
    const coc = () => ({ uAperture: 0, uFocus: 5, uMaxCoc: 24, uHalfH: 540, uProjZ: new Vector2() });
    this.pre = passMaterial('dofPrefilter', PREFILTER, { tColor: null, tDepth: null, tAO: null, uAO: 1, ...coc() });
    this.tileA = passMaterial('dofTile', TILE, { tSrc: null }, { GATHER: 1 });
    this.tileB = passMaterial('dofTileSpread', TILE, { tSrc: null }, { REACH: 3 });
    this.gather = passMaterial('dofGather', GATHER, { tSrc: null, tTile: null }, { TAPS: 64 });
    this.fill = passMaterial('dofFill', FILL, { tTile: null, tBack: null, tFront: null }, { SPACING: '0.110' }); // the 3 x 3 fill has to span the distance between two taps
    const comp = () => ({ tColor: null, tDepth: null, tBack: null, tFront: null, tAO: null, uAO: 1, uMotion: 0, uReproject: new Matrix4(), ...coc() });
    this.compose = passMaterial('lensCompose', COMPOSE, comp(), { DOF: 1 });
    this.composeSharp = passMaterial('lensComposeSharp', COMPOSE, comp());
    this.targets = null; // only allocated while in use: about 40 MB at 1440p
    this.w = this.h = 1;
    this.prev = new Matrix4(); this.hasPrev = false;
    this.vp = new Matrix4();
  }

  get materials() { return [this.pre, this.tileA, this.tileB, this.gather, this.fill, this.compose, this.composeSharp]; }

  setQuality(q) { if (this.gather.defines.TAPS === TAPS[q]) return; this.gather.defines.TAPS = TAPS[q]; this.fill.defines.SPACING = (0.88 / Math.sqrt(TAPS[q])).toFixed(3); this.gather.needsUpdate = this.fill.needsUpdate = true; }

  setSize(w, h) { this.w = w; this.h = h; this.release(); }

  release() {
    if (this.targets) for (const t of Object.values(this.targets)) t.dispose();
    this.targets = null;
  }

  /** Call every frame, used or not, so motion blur has a valid previous view when it starts. */
  track(camera) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
  endFrame() { this.prev.copy(this.vp); this.hasPrev = true; }

  render(quad, color, depth, ao, camera, p) {
    const w = this.w, h = this.h, hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));
    const T = this.targets ??= {
      half: postTarget(hw, hh), tileA: postTarget(Math.ceil(hw / 8), Math.ceil(hh / 8)), tileB: postTarget(Math.ceil(hw / 8), Math.ceil(hh / 8)),
      g: postTarget(hw, hh, { count: 2 }), f: postTarget(hw, hh, { count: 2 }), out: postTarget(w, h),
    };
    const dof = p.aperture > 0, P = camera.projectionMatrix.elements, comp = dof ? this.compose : this.composeSharp;
    for (const m of dof ? this.dofMats ??= [this.pre, this.compose] : this.sharpMats ??= [this.composeSharp]) {
      const u = m.uniforms;
      u.tColor.value = color; u.tDepth.value = depth; u.tAO.value = ao; u.uAO.value = ao ? p.ao : 0;
      u.uAperture.value = p.aperture; u.uFocus.value = Math.max(0.05, p.focus); u.uHalfH.value = hh; u.uMaxCoc.value = Math.min(24, hh * 0.045);
      u.uProjZ.value.set(P[10], P[14]);
    }
    if (dof) {
      quad.draw(this.pre, T.half);
      this.tileA.uniforms.tSrc.value = T.half.texture; quad.draw(this.tileA, T.tileA);
      this.tileB.uniforms.tSrc.value = T.tileA.texture; quad.draw(this.tileB, T.tileB);
      this.gather.uniforms.tSrc.value = T.half.texture; this.gather.uniforms.tTile.value = T.tileB.texture; quad.draw(this.gather, T.g);
      this.fill.uniforms.tTile.value = T.tileB.texture; this.fill.uniforms.tBack.value = T.g.textures[0]; this.fill.uniforms.tFront.value = T.g.textures[1]; quad.draw(this.fill, T.f);
      comp.uniforms.tBack.value = T.f.textures[0]; comp.uniforms.tFront.value = T.f.textures[1];
    }
    comp.uniforms.uMotion.value = this.hasPrev ? p.motionBlur : 0;
    if (this.hasPrev && p.motionBlur > 0) comp.uniforms.uReproject.value.copy(this.vp).invert().premultiply(this.prev);
    quad.draw(comp, T.out);
    return T.out.texture;
  }

  dispose() { this.release(); for (const m of this.materials) m.dispose(); }
}
