// The one final pass: applies ambient occlusion, mixes in lens veil and shafts, then does everything a camera
// and a print would do, in that order.
//
// TONE CURVE. AgX and ACES both failed the colour checker: AgX pushed the kingfisher's blue 7 to 17
// degrees towards cyan and halved the orange, ACES clips it to neon. This one works in Oklab. Only
// brightness goes through the film curve (toe, long shoulder to 40x white); hue is
// carried through untouched, so greys are exactly neutral and orange stays orange at any exposure. Colour fades
// towards white high on the shoulder as film does, and whatever would leave sRGB is pulled in with
// a soft knee instead of being clipped per channel.
import { Vector2, Vector3 } from 'three';
import { AO_UPSAMPLE } from './ao.js';
import { LINEAR_DEPTH, passMaterial } from './fsq.js';
import { noiseTexture } from './noise.js';

// Lottes' curve z / (z^d * b + c), z = y^a, through (0.18, 0.18) and (40, 1).
export const CURVE = (() => {
  const a = 1.24, d = 0.972, mid = 0.18, top = 40;
  const p = top ** (a * d), q = mid ** (a * d), k = (p - q) * mid;
  return { a, d, b: (-(mid ** a) + top ** a * mid) / k, c: (p * mid ** a - top ** a * q * mid) / k };
})();
const f = (x) => { const s = x.toPrecision(9); return /[.e]/.test(s) ? s : `${s}.0`; };

const FILM = /* glsl */`
uniform sampler2D tNoise;
uniform vec2 uNoiseShift;
uniform float uGrain;

vec3 toSRGB( vec3 c ) { return mix( c * 12.92, 1.055 * pow( max( c, vec3( 1e-6 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }

// c is display-encoded. Grain sits in the mid-tones like silver does: clean highlights, quiet blacks.
vec3 filmOut( vec3 c, vec2 frag ) {
	vec4 n = textureLod( tNoise, ( frag + uNoiseShift ) / 256.0, 0.0 ) - 0.5;
	float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
	float amount = uGrain * ( 0.25 + 3.0 * l * ( 1.0 - l ) ) * ( 1.0 - 0.6 * l );
	vec3 noise = ( n.r * 0.8 + n.gba * 0.25 ) * amount + ( n.gba + n.bar ) / 255.0 * 1.45; // grain, and triangular dither to 8 bits
	return c + noise * min( l * 500.0, 1.0 ); // a full fade is truly black
}`;

const GRADE = /* glsl */`
precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform sampler2D tBloom;
uniform sampler2D tShafts;
uniform sampler2D tMeter;
uniform float uAO, uExposure, uBloom, uShafts, uVignette, uSaturation, uContrast, uChroma, uFade, uFlash, uAuto, uSharpen, uAspect;
uniform vec3 uTint;
in vec2 vUv;
out vec4 o;
${LINEAR_DEPTH}
${AO_UPSAMPLE}
${FILM}

const vec3 LUM = vec3( 0.2126, 0.7152, 0.0722 );

vec3 oklab( vec3 c ) {
	vec3 k = vec3( dot( c, vec3( 0.4122214708, 0.5363325363, 0.0514459929 ) ), dot( c, vec3( 0.2119034982, 0.6806995451, 0.1073969566 ) ), dot( c, vec3( 0.0883024619, 0.2817188376, 0.6299787005 ) ) );
	k = pow( max( k, vec3( 0.0 ) ), vec3( 1.0 / 3.0 ) );
	return vec3( dot( k, vec3( 0.2104542553, 0.7936177850, -0.0040720468 ) ), dot( k, vec3( 1.9779984951, -2.4285922050, 0.4505937099 ) ), dot( k, vec3( 0.0259040371, 0.7827717662, -0.8086757660 ) ) );
}
vec3 fromOklab( vec3 c ) {
	vec3 k = vec3( c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, c.x - 0.0894841775 * c.y - 1.2914855480 * c.z );
	k = k * k * k;
	return vec3( dot( k, vec3( 4.0767416621, -3.3077115913, 0.2309699292 ) ), dot( k, vec3( -1.2684380046, 2.6097574011, -0.3413193965 ) ), dot( k, vec3( -0.0041960863, -0.7034186147, 1.7076147010 ) ) );
}

vec3 film( vec3 c ) {
	c = max( c, vec3( 0.0 ) );
	float y = max( dot( c, LUM ), 1e-6 );
	float z = pow( 0.18 * pow( y / 0.18, uContrast ), ${f(CURVE.a)} );
	float yo = min( z / ( pow( z, ${f(CURVE.d)} ) * ${f(CURVE.b)} + ${f(CURVE.c)} ), 1.0 );
	vec3 lab = oklab( c * ( yo / y ) );
	lab.yz *= uSaturation * ( 1.0 - 0.55 * yo * yo );
	vec3 r = fromOklab( lab );
	// distance to the edge of sRGB, seen from the grey of the same brightness: 1 = on the edge
	float g = clamp( dot( r, LUM ), 1e-4, 0.9999 );
	vec3 e = max( ( r - g ) / ( 1.0 - g ), ( g - r ) / g );
	float m = max( e.r, max( e.g, e.b ) );
	float knee = mix( 0.9, 0.62, min( yo * 2.0, 1.0 ) ); // earlier for bright colours: that is where a screen turns neon
	if ( m > knee ) {
		float u = ( m - knee ) / ( 1.0 - knee );
		lab.yz *= ( knee + ( 1.0 - knee ) * u / ( 1.0 + u ) ) / m;
		r = fromOklab( lab );
	}
	return clamp( r, 0.0, 1.0 );
}

void main() {
	vec2 c = vUv - 0.5;
	float corner = dot( c * vec2( uAspect, 1.0 ), c * vec2( uAspect, 1.0 ) ) / ( 0.25 * ( uAspect * uAspect + 1.0 ) ); // 1 in the corners

	vec4 px = texture( tColor, vUv );
	vec3 col = px.rgb;
	if ( uSharpen > 0.0 ) {
		// Only when the picture is being enlarged. Works on compressed values so bright edges get no halo.
		vec2 t = 1.0 / vec2( textureSize( tColor, 0 ) );
		vec3 n = texture( tColor, vUv + vec2( t.x, 0.0 ) ).rgb, s = texture( tColor, vUv - vec2( t.x, 0.0 ) ).rgb, w = texture( tColor, vUv + vec2( 0.0, t.y ) ).rgb, e = texture( tColor, vUv - vec2( 0.0, t.y ) ).rgb;
		float l0 = dot( col, LUM ) * uExposure, l1 = dot( n + s + w + e, LUM ) * 0.25 * uExposure;
		col *= clamp( 1.0 + uSharpen * ( l0 / ( 1.0 + l0 ) - l1 / ( 1.0 + l1 ) ) * 2.0, 0.8, 1.25 );
	}
	if ( uChroma > 0.0 ) {
		// lateral colour: red and blue focus at slightly different sizes, so only the corners show it
		vec2 k = c * corner * uChroma;
		col.r = texture( tColor, vUv + k ).r;
		col.b = texture( tColor, vUv - k ).b;
	}
	if ( uAO > 0.0 && px.a < 0.995 )
		col *= mix( 1.0, sampleAO( vUv, linearDepth( texture( tDepth, vUv ).r ) ), uAO * ( 1.0 - px.a ) );

	col = mix( col, texture( tBloom, vUv ).rgb, uBloom );
	if ( uShafts > 0.0 ) col += texture( tShafts, vUv ).rgb * uShafts;

	float ev = uExposure;
	#ifdef METER
		// hold the average near middle grey, but never by more than about two thirds of a stop
		ev *= exp2( clamp( ( log2( 0.16 / max( uExposure, 1e-3 ) ) - texelFetch( tMeter, ivec2( 0 ), 0 ).r ) * 0.5, -0.7, 0.7 ) * uAuto );
	#endif
	col *= ev * uTint;

	// cos^4 falloff of a real lens, with the strength exposed
	float v = 1.0 / ( 1.0 + corner * uVignette );
	col *= v * v;

	col = film( col * ( 1.0 + 4.0 * uFlash ) + uFlash * uFlash * uFlash * 6.0 ); // over-exposed first, white last
	col = mix( col, vec3( 1.0 ), uFlash * uFlash * uFlash );
	float open = 1.0 - uFade;
	col *= open * open; // eased, so black arrives gently

	#ifdef LDR
		o = vec4( toSRGB( col ), 1.0 );
		o.a = dot( o.rgb, vec3( 0.299, 0.587, 0.114 ) ); // brightness for FXAA
	#else
		o = vec4( filmOut( toSRGB( col ), gl_FragCoord.xy ), 1.0 );
	#endif
}`;

// FXAA (after Lottes, quality variant with an edge search), used where MSAA is not. Also adds the grain, so it stays crisp.
const FXAA = /* glsl */`
precision highp float;
uniform sampler2D tSrc;
in vec2 vUv;
out vec4 o;
${FILM}
#define L( x, y ) textureLod( tSrc, vUv + vec2( x, y ) * t, 0.0 ).a
vec3 fxaa() {
	vec2 t = 1.0 / vec2( textureSize( tSrc, 0 ) );
	vec4 m = textureLod( tSrc, vUv, 0.0 );
	float n = L( 0, 1 ), s = L( 0, -1 ), e = L( 1, 0 ), w = L( -1, 0 );
	float hi = max( m.a, max( max( n, s ), max( e, w ) ) ), lo = min( m.a, min( min( n, s ), min( e, w ) ) ), range = hi - lo;
	if ( range < max( 0.04, hi * 0.11 ) ) return m.rgb;
	float ne = L( 1, 1 ), nw = L( -1, 1 ), se = L( 1, -1 ), sw = L( -1, -1 );
	float sub = clamp( abs( ( 2.0 * ( n + s + e + w ) + ne + nw + se + sw ) / 12.0 - m.a ) / range, 0.0, 1.0 );
	sub = smoothstep( 0.0, 1.0, sub ); sub = sub * sub * 0.6;
	float eh = abs( nw + sw - 2.0 * w ) + 2.0 * abs( n + s - 2.0 * m.a ) + abs( ne + se - 2.0 * e );
	float ev = abs( nw + ne - 2.0 * n ) + 2.0 * abs( w + e - 2.0 * m.a ) + abs( sw + se - 2.0 * s );
	bool horiz = eh >= ev;
	float a = horiz ? s : w, b = horiz ? n : e;
	float ga = abs( a - m.a ), gb = abs( b - m.a );
	float stepLen = horiz ? t.y : t.x;
	float mid;
	if ( ga >= gb ) { stepLen = -stepLen; mid = 0.5 * ( a + m.a ); } else mid = 0.5 * ( b + m.a );
	float grad = max( ga, gb ) * 0.25;
	vec2 at = vUv + ( horiz ? vec2( 0.0, stepLen * 0.5 ) : vec2( stepLen * 0.5, 0.0 ) ), dir = horiz ? vec2( t.x, 0.0 ) : vec2( 0.0, t.y );
	vec2 p1 = at - dir, p2 = at + dir;
	float d1 = 0.0, d2 = 0.0;
	bool done1 = false, done2 = false;
	float q = 1.0;
	for ( int i = 0; i < 8; i ++ ) {
		if ( ! done1 ) { d1 = textureLod( tSrc, p1, 0.0 ).a - mid; done1 = abs( d1 ) >= grad; }
		if ( ! done2 ) { d2 = textureLod( tSrc, p2, 0.0 ).a - mid; done2 = abs( d2 ) >= grad; }
		if ( done1 && done2 ) break;
		q = i < 3 ? 1.5 : 2.5;
		if ( ! done1 ) p1 -= dir * q;
		if ( ! done2 ) p2 += dir * q;
	}
	float l1 = horiz ? vUv.x - p1.x : vUv.y - p1.y, l2 = horiz ? p2.x - vUv.x : p2.y - vUv.y;
	bool first = l1 < l2;
	float off = 0.5 - min( l1, l2 ) / ( l1 + l2 );
	if ( ( ( first ? d1 : d2 ) < 0.0 ) == ( m.a - mid < 0.0 ) ) off = 0.0;
	off = max( off, sub );
	return textureLod( tSrc, vUv + ( horiz ? vec2( 0.0, off * stepLen ) : vec2( off * stepLen, 0.0 ) ), 0.0 ).rgb;
}
void main() { o = vec4( filmOut( fxaa(), gl_FragCoord.xy ), 1.0 ); }`;

export class Grade {
  constructor() {
    this.noise = noiseTexture(256);
    this.shift = new Vector2();
    const film = () => ({ tNoise: this.noise, uNoiseShift: null, uGrain: 0 });
    const make = (defines) => passMaterial('grade', GRADE, {
      tColor: null, tDepth: null, tAO: null, tBloom: null, tShafts: null, tMeter: null, uProjZ: new Vector2(), uTint: new Vector3(1, 1, 1),
      uAO: 0, uExposure: 1, uBloom: 0, uShafts: 0, uVignette: 0, uSaturation: 1, uContrast: 1, uChroma: 0, uFade: 0, uFlash: 0, uAuto: 0, uSharpen: 0, uAspect: 1, ...film(),
    }, defines);
    // four fixed variants, so that turning auto exposure on never stalls on a compile
    this.variants = [make({}), make({ METER: 1 }), make({ LDR: 1 }), make({ LDR: 1, METER: 1 })];
    this.fxaa = passMaterial('fxaa', FXAA, { tSrc: null, ...film() });
    for (const m of this.materials) m.uniforms.uNoiseShift.value = this.shift;
  }
  get materials() { return [...(this.variants ?? []), this.fxaa]; }
  pick(ldr, meter) { return this.variants[(ldr ? 2 : 0) + (meter ? 1 : 0)]; }
  /** New grain each drawn frame; the step is irrational-ish so the pattern never visibly scrolls. */
  advance(frame) { this.shift.set((frame * 157) % 256, (frame * 89 + ((frame >> 3) * 37)) % 256); }
  dispose() { for (const m of this.materials) m.dispose(); this.noise.dispose(); }
}
