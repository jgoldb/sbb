// Ground-truth ambient occlusion (Jimenez 2016, structure after XeGTAO) at half resolution, straight
// from the depth buffer. Output: r = visibility 0..1, g = distance, which the blur and the
// final upsample use to stay on the right side of edges.
import { HalfFloatType, NearestFilter, RGFormat, Vector2 } from 'three';
import { LINEAR_DEPTH, passMaterial, postTarget } from './fsq.js';

const GTAO = /* glsl */`
precision highp float;
uniform highp sampler2D tDepth;
uniform vec2 uScale;     // 1 / (P[0][0], P[1][1])
uniform float uRadius;   // metres
uniform float uMaxPx;    // search radius limit in full-res pixels
out vec4 o;
${LINEAR_DEPTH}
#define PI 3.14159265
#define HALF_PI 1.57079633

ivec2 gSize;
float zAt( ivec2 p ) { return linearDepth( texelFetch( tDepth, clamp( p, ivec2( 0 ), gSize - 1 ), 0 ).r ); }
vec3 posAt( ivec2 p, float z ) { return vec3( ( ( vec2( p ) + 0.5 ) / vec2( gSize ) * 2.0 - 1.0 ) * uScale * z, -z ); }

void main() {
	gSize = textureSize( tDepth, 0 );
	ivec2 hp = ivec2( gl_FragCoord.xy ), p = min( hp * 2, gSize - 1 );
	float raw = texelFetch( tDepth, p, 0 ).r;
	float z = linearDepth( raw );
	float pxPerM = float( gSize.y ) * 0.5 / ( uScale.y * z );
	float radPx = min( uRadius * pxPerM, uMaxPx );
	// sky, and things so far away that the effect would be under two pixels
	if ( raw >= 1.0 || radPx < 2.0 ) { o = vec4( 1.0, min( z, 6e4 ), 0.0, 0.0 ); return; }

	// Normal from depth: on each axis take the neighbour that lies on the same surface.
	vec3 P = posAt( p, z );
	float zl = zAt( p - ivec2( 1, 0 ) ), zr = zAt( p + ivec2( 1, 0 ) ), zd = zAt( p - ivec2( 0, 1 ) ), zu = zAt( p + ivec2( 0, 1 ) );
	vec3 dx = abs( zr - z ) < abs( z - zl ) ? posAt( p + ivec2( 1, 0 ), zr ) - P : P - posAt( p - ivec2( 1, 0 ), zl );
	vec3 dy = abs( zu - z ) < abs( z - zd ) ? posAt( p + ivec2( 0, 1 ), zu ) - P : P - posAt( p - ivec2( 0, 1 ), zd );
	vec3 N = normalize( cross( dx, dy ) );
	vec3 V = normalize( -P );
	P *= 0.9992; // lift off the surface: depth is quantised

	// 4 x 4 ordered pattern whose average the 4-wide blur recovers exactly. One value turns the slices, the
	// other slides the samples along them; together the 16 pairs are spread evenly over the unit square.
	int k = ( ( ( hp.x ^ hp.y ) & 1 ) << 3 ) | ( ( hp.y & 1 ) << 2 ) | ( ( ( ( hp.x ^ hp.y ) >> 1 ) & 1 ) << 1 ) | ( ( hp.y >> 1 ) & 1 );
	float rot = ( float( k ) + 0.5 ) / 16.0, jit = ( float( ( k * 7 + 3 ) & 15 ) + 0.5 ) / 16.0;

	float rad = radPx / pxPerM; // metres actually covered after the pixel limit
	float vis = 0.0;
	for ( int s = 0; s < SLICES; s ++ ) {
		float phi = ( float( s ) + rot ) * PI / float( SLICES );
		vec2 om = vec2( cos( phi ), sin( phi ) );
		vec3 D = vec3( om, 0.0 );
		vec3 ortho = D - dot( D, V ) * V;
		vec3 axis = normalize( cross( ortho, V ) );
		vec3 pn = N - axis * dot( N, axis );
		float len = max( length( pn ), 1e-4 );
		float cn = clamp( dot( pn, V ) / len, 0.0, 1.0 );
		float n = sign( dot( ortho, pn ) ) * acos( cn );
		float low0 = cos( n - HALF_PI ), low1 = cos( n + HALF_PI ); // where the surface itself ends the view
		float h0 = low0, h1 = low1;
		for ( int j = 0; j < STEPS; j ++ ) {
			float t = ( float( j ) + jit ) / float( STEPS );
			t = t * t + 1.4 / radPx; // dense near the point, where contact shadows live
			ivec2 off = ivec2( round( om * t * radPx ) );
			ivec2 a = p + off, b = p - off;
			vec3 da = posAt( a, zAt( a ) ) - P, db = posAt( b, zAt( b ) ) - P;
			float la = length( da ), lb = length( db );
			// Fade with distance, counting depth more than sideways reach: a thin pole in
			// front of a far wall must not shade the wall.
			float wa = clamp( 2.0 - 2.0 * length( vec3( da.xy, da.z * 1.4 ) ) / rad, 0.0, 1.0 );
			float wb = clamp( 2.0 - 2.0 * length( vec3( db.xy, db.z * 1.4 ) ) / rad, 0.0, 1.0 );
			h1 = max( h1, mix( low1, dot( da, V ) / la, wa ) );
			h0 = max( h0, mix( low0, dot( db, V ) / lb, wb ) );
		}
		float a0 = -acos( clamp( h0, -1.0, 1.0 ) ), a1 = acos( clamp( h1, -1.0, 1.0 ) );
		float sn = sin( n );
		vis += len * ( cn + 2.0 * a0 * sn - cos( 2.0 * a0 - n ) + cn + 2.0 * a1 * sn - cos( 2.0 * a1 - n ) ) * 0.25;
	}
	vis = clamp( vis / float( SLICES ), 0.03, 1.0 );
	o = vec4( mix( vis, 1.0, smoothstep( 6.0, 2.0, radPx ) ), z, 0.0, 0.0 );
}`;

const BLUR = /* glsl */`
precision highp float;
uniform highp sampler2D tAO;
out vec4 o;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy ), top = textureSize( tAO, 0 ) - 1;
	vec2 c = texelFetch( tAO, p, 0 ).rg;
	float l = texelFetch( tAO, max( p - ivec2( 1, 0 ), ivec2( 0 ) ), 0 ).g, r = texelFetch( tAO, min( p + ivec2( 1, 0 ), top ), 0 ).g;
	float d = texelFetch( tAO, max( p - ivec2( 0, 1 ), ivec2( 0 ) ), 0 ).g, u = texelFetch( tAO, min( p + ivec2( 0, 1 ), top ), 0 ).g;
	// follow the slope of the surface so grazing floors blur as well as walls
	vec2 g = vec2( abs( r - c.g ) < abs( c.g - l ) ? r - c.g : c.g - l, abs( u - c.g ) < abs( c.g - d ) ? u - c.g : c.g - d );
	float tol = 1.0 / ( c.g * 0.012 + dot( abs( g ), vec2( 0.5 ) ) + 1e-4 );
	float sum = 0.0, wsum = 0.0;
	for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) {
		vec2 s = texelFetch( tAO, clamp( p + ivec2( x, y ), ivec2( 0 ), top ), 0 ).rg;
		float e = ( s.g - c.g - dot( g, vec2( x, y ) ) ) * tol;
		// half weight on the rim makes the window exactly one 4-pixel pattern wide
		float w = ( abs( x ) == 2 ? 0.5 : 1.0 ) * ( abs( y ) == 2 ? 0.5 : 1.0 ) * exp( - e * e );
		sum += s.r * w; wsum += w;
	}
	o = vec4( wsum > 0.0 ? sum / wsum : c.r, c.g, 0.0, 0.0 );
}`;

/** Joint bilateral upsample used by whoever applies the AO. Needs tAO, tDepth and linearDepth(). */
export const AO_UPSAMPLE = /* glsl */`
uniform highp sampler2D tAO;
float sampleAO( vec2 uv, float z ) {
	ivec2 size = textureSize( tAO, 0 );
	vec2 q = uv * vec2( size ) - 0.25; // half-res texel i was computed at full-res pixel 2i
	vec2 f = fract( q );
	ivec2 a = clamp( ivec2( floor( q ) ), ivec2( 0 ), size - 1 ), b = min( a + 1, size - 1 );
	vec2 s0 = texelFetch( tAO, a, 0 ).rg, s1 = texelFetch( tAO, ivec2( b.x, a.y ), 0 ).rg;
	vec2 s2 = texelFetch( tAO, ivec2( a.x, b.y ), 0 ).rg, s3 = texelFetch( tAO, b, 0 ).rg;
	vec4 w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y ) + 0.01;
	vec4 dz = abs( vec4( s0.g, s1.g, s2.g, s3.g ) - z ) / z;
	w /= 0.002 + dz * dz * 40.0 + dz;
	return dot( w, vec4( s0.r, s1.r, s2.r, s3.r ) ) / dot( w, vec4( 1.0 ) );
}`;

const COST = { low: [1, 4], medium: [2, 4], high: [2, 6], ultra: [3, 10] };

export class AmbientOcclusion {
  constructor() {
    this.gtao = passMaterial('gtao', GTAO, { tDepth: null, uScale: new Vector2(), uProjZ: new Vector2(), uRadius: 1.1, uMaxPx: 256 }, { SLICES: 2, STEPS: 6 });
    this.blur = passMaterial('aoBlur', BLUR, { tAO: null });
    const opts = { type: HalfFloatType, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter };
    this.a = postTarget(1, 1, opts);
    this.b = postTarget(1, 1, opts);
    this.radius = 1.1;
  }

  setQuality(q) {
    const [slices, steps] = COST[q], d = this.gtao.defines;
    if (d.SLICES === slices && d.STEPS === steps) return;
    d.SLICES = slices; d.STEPS = steps;
    this.gtao.needsUpdate = true;
  }

  setSize(w, h) {
    const x = Math.max(1, Math.ceil(w / 2)), y = Math.max(1, Math.ceil(h / 2));
    this.a.setSize(x, y); this.b.setSize(x, y);
  }

  get texture() { return this.b.texture; }

  render(quad, depth, camera, height) {
    const u = this.gtao.uniforms, P = camera.projectionMatrix.elements;
    u.tDepth.value = depth;
    u.uScale.value.set(1 / P[0], 1 / P[5]);
    u.uProjZ.value.set(P[10], P[14]);
    u.uRadius.value = this.radius;
    u.uMaxPx.value = height * 0.18; // keeps close-ups affordable
    quad.draw(this.gtao, this.a);
    this.blur.uniforms.tAO.value = this.a.texture;
    quad.draw(this.blur, this.b);
  }

  dispose() { this.gtao.dispose(); this.blur.dispose(); this.a.dispose(); this.b.dispose(); }
}
