// Lens veil. A pyramid of half-size copies is blended back up with weights that sum to one, then the
// final pass mixes a few percent of it over the picture: light is moved, never added, and there is
// no brightness threshold, so nothing "switches on". The first step uses a Karis average
// so that a lone sparkling pixel does not flicker as a big blob.
// The same pyramid feeds the slow automatic exposure and the sun shafts.
import { NearestFilter, Vector2 } from 'three';
import { passMaterial, postTarget } from './fsq.js';

const DOWN = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
in vec2 vUv;
out vec4 o;
void main() {
	vec2 t = 1.0 / vec2( textureSize( tSrc, 0 ) );
	#define S( x, y ) texture( tSrc, vUv + t * vec2( x, y ) ).rgb
	vec3 a = S( -2, 2 ), b = S( 0, 2 ), c = S( 2, 2 ), d = S( -2, 0 ), e = S( 0, 0 ), f = S( 2, 0 ), g = S( -2, -2 ), h = S( 0, -2 ), i = S( 2, -2 );
	vec3 j = S( -1, 1 ), k = S( 1, 1 ), l = S( -1, -1 ), m = S( 1, -1 );
	#ifdef FIRST
		#define KARIS( v ) ( 1.0 / ( 1.0 + max( v.r, max( v.g, v.b ) ) * 0.25 ) )
		vec3 q0 = ( j + k + l + m ) * 0.25, q1 = ( a + b + d + e ) * 0.25, q2 = ( b + c + e + f ) * 0.25, q3 = ( d + e + g + h ) * 0.25, q4 = ( e + f + h + i ) * 0.25;
		float w0 = 0.5 * KARIS( q0 ), w1 = 0.125 * KARIS( q1 ), w2 = 0.125 * KARIS( q2 ), w3 = 0.125 * KARIS( q3 ), w4 = 0.125 * KARIS( q4 );
		vec3 r = ( q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4 ) / ( w0 + w1 + w2 + w3 + w4 );
		// the disc of the sun is thousands of times brighter than the sky; a lens veil that strong is a white-out
		float peak = max( r.r, max( r.g, r.b ) );
		o = vec4( max( r, vec3( 0.0 ) ) / ( 1.0 + peak / 400.0 ), 1.0 );
	#else
		o = vec4( ( j + k + l + m ) * 0.125 + e * 0.125 + ( b + d + f + h ) * 0.0625 + ( a + c + g + i ) * 0.03125, 1.0 );
	#endif
}`;

const UP = /* glsl */`
precision highp float;
uniform sampler2D tSrc;   // smaller level, already blended
uniform sampler2D tSame;  // this level
uniform float uSpread;    // share taken from the wider blur
in vec2 vUv;
out vec4 o;
void main() {
	vec2 t = 1.0 / vec2( textureSize( tSrc, 0 ) );
	vec3 s = texture( tSrc, vUv ).rgb * 4.0;
	s += ( S2( -1, 0 ) + S2( 1, 0 ) + S2( 0, -1 ) + S2( 0, 1 ) ) * 2.0;
	s += S2( -1, -1 ) + S2( 1, -1 ) + S2( -1, 1 ) + S2( 1, 1 );
	o = vec4( mix( texture( tSame, vUv ).rgb, s / 16.0, uSpread ), 1.0 );
}`.replace('in vec2 vUv;', 'in vec2 vUv;\n#define S2( x, y ) texture( tSrc, vUv + t * vec2( x, y ) ).rgb');

// Mean log brightness of the frame, eased over time into a 1 x 1 texture.
const METER = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
uniform sampler2D tOld;
uniform float uRate;
in vec2 vUv;
out vec4 o;
void main() {
	float s = 0.0, w = 0.0;
	for ( int y = 0; y < 7; y ++ ) for ( int x = 0; x < 9; x ++ ) {
		vec2 uv = ( vec2( x, y ) + 0.5 ) / vec2( 9.0, 7.0 );
		vec2 c = uv - 0.5;
		float k = 1.0 - dot( c, c ) * 1.2; // centre weighted, like a camera
		s += k * log2( max( dot( texture( tSrc, uv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ) );
		w += k;
	}
	float old = texelFetch( tOld, ivec2( 0 ), 0 ).r;
	o = vec4( mix( old, s / w, uRate ), 0.0, 0.0, 1.0 );
}`;

const MAX_LEVELS = 7;

export class Bloom {
  constructor() {
    this.first = passMaterial('bloomFirst', DOWN, { tSrc: null }, { FIRST: 1 });
    this.down = passMaterial('bloomDown', DOWN, { tSrc: null });
    this.up = passMaterial('bloomUp', UP, { tSrc: null, tSame: null, uSpread: 0.62 });
    this.meter = passMaterial('meter', METER, { tSrc: null, tOld: null, uRate: 1 });
    this.levels = 6;
    this.d = []; this.u = [];
    for (let i = 0; i < MAX_LEVELS; i++) { this.d.push(postTarget(1, 1)); this.u.push(postTarget(1, 1)); }
    const m = { minFilter: NearestFilter, magFilter: NearestFilter };
    this.m0 = postTarget(1, 1, m); this.m1 = postTarget(1, 1, m);
    this.metered = false;
  }

  setSize(w, h) {
    // stop when the smallest level is a few pixels high
    this.levels = Math.max(2, Math.min(MAX_LEVELS, Math.floor(Math.log2(Math.max(8, Math.min(w, h)))) - 2));
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
      this.d[i].setSize(w, h); this.u[i].setSize(w, h);
    }
  }

  get texture() { return this.u[0].texture; }
  /** Quarter-resolution, lightly blurred picture. */
  get small() { return this.d[1].texture; }

  render(quad, source) {
    const n = this.levels, up = this.up.uniforms;
    this.first.uniforms.tSrc.value = source;
    quad.draw(this.first, this.d[0]);
    for (let i = 1; i < n; i++) { this.down.uniforms.tSrc.value = this.d[i - 1].texture; quad.draw(this.down, this.d[i]); }
    for (let i = n - 2; i >= 0; i--) {
      up.tSrc.value = i === n - 2 ? this.d[n - 1].texture : this.u[i + 1].texture;
      up.tSame.value = this.d[i].texture;
      quad.draw(this.up, this.u[i]);
    }
  }

  /** Eases the light meter; returns the 1 x 1 texture holding log2 of the average brightness. */
  measure(quad, dt, rate) {
    const u = this.meter.uniforms;
    u.tSrc.value = this.d[Math.min(4, this.levels - 1)].texture;
    u.tOld.value = this.m0.texture;
    u.uRate.value = this.metered ? 1 - Math.exp(-dt * rate) : 1;
    this.metered = true;
    quad.draw(this.meter, this.m1);
    const t = this.m0; this.m0 = this.m1; this.m1 = t;
    return this.m0.texture;
  }

  dispose() {
    for (const m of [this.first, this.down, this.up, this.meter]) m.dispose();
    for (const t of [...this.d, ...this.u, this.m0, this.m1]) t.dispose();
  }
}

// Sun shafts: smear the sky near the sun outwards from it, at quarter resolution, in two
// passes (12 x 12 taps act like 144). Anything in front of the sky is black, so it cuts the light.
const SHAFT = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
uniform highp sampler2D tDepth;
uniform vec2 uSun;
uniform float uAspect, uStep;
in vec2 vUv;
out vec4 o;
vec3 tap( vec2 uv ) {
	vec2 e = min( uv, 1.0 - uv );
	if ( min( e.x, e.y ) < 0.0 ) return vec3( 0.0 );
	#ifdef FIRST
		float sky = step( 1.0, texture( tDepth, uv ).r );
		vec2 d = ( uv - uSun ) * vec2( uAspect, 1.0 );
		vec3 c = texture( tSrc, uv ).rgb;
		c *= 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) * 0.05 );
		return c * sky * exp( - dot( d, d ) * 9.0 );
	#else
		return texture( tSrc, uv ).rgb;
	#endif
}
void main() {
	vec2 dir = ( uSun - vUv ) * uStep;
	vec3 s = vec3( 0.0 );
	float w = 0.0, k = 1.0;
	for ( float i = 0.0; i < 12.0; i ++ ) { s += tap( vUv + dir * i ) * k; w += k; k *= 0.95; }
	o = vec4( s / w, 1.0 );
}`;

export class Shafts {
  constructor() {
    const u = () => ({ tSrc: null, tDepth: null, uSun: new Vector2(), uAspect: 1, uStep: 0 });
    this.p1 = passMaterial('shafts1', SHAFT, u(), { FIRST: 1 });
    this.p2 = passMaterial('shafts2', SHAFT, u());
    this.a = postTarget(1, 1); this.b = postTarget(1, 1);
  }
  setSize(w, h) { this.a.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); this.b.setSize(this.a.width, this.a.height); }
  get texture() { return this.b.texture; }
  render(quad, small, depth, sun, aspect) {
    for (const m of [this.p1, this.p2]) { m.uniforms.uSun.value.set(sun[0], sun[1]); m.uniforms.uAspect.value = aspect; }
    const a = this.p1.uniforms, b = this.p2.uniforms;
    a.tSrc.value = small; a.tDepth.value = depth; a.uStep.value = 0.72 / 144;
    quad.draw(this.p1, this.a);
    b.tSrc.value = this.a.texture; b.uStep.value = 0.72 / 12;
    quad.draw(this.p2, this.b);
  }
  dispose() { this.p1.dispose(); this.p2.dispose(); this.a.dispose(); this.b.dispose(); }
}
