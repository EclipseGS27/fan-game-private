// A small WebGL2 renderer. The scene is drawn at true pixel-art resolution
// with no smoothing, then blown up by a whole number.

const VS = `#version 300 es
in vec2 p; in vec2 uv; in vec4 c; uniform vec2 res; out vec2 u; out vec4 k;
void main(){ u=uv; k=c; gl_Position=vec4(p.x/res.x*2.-1., 1.-p.y/res.y*2., 0, 1); }`;
const FS = `#version 300 es
precision highp float; in vec2 u; in vec4 k; uniform sampler2D t; out vec4 o;
void main(){ vec4 c = u.x<-.5 ? vec4(1) : texture(t,u); o = c*k; if(o.a<.02) discard; o.rgb*=o.a; if(u.y<-1.5) o.a=0.; }`;
const FULL = `#version 300 es
in vec2 p; out vec2 v; void main(){ v=p*.5+.5; gl_Position=vec4(p,0,1); }`;

const GROUND = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform vec2 res; uniform float hy, sy, cx, rw, travel, beat, low, energy, time, od, kick; uniform int kind; uniform float lane[4];
uniform vec3 C[8]; uniform vec4 ring[6]; uniform vec3 ringC[6]; uniform vec3 laneC[4];
float h1(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.y*7.); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+17.3)); }
float bayer(vec2 p){ ivec2 q=ivec2(p)&3; int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[q.y*4+q.x])+.5)/16.; }
vec3 vor(vec2 p){ vec2 g=floor(p), f=fract(p); float a=9., b=9.; float id=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 n=vec2(i,j); vec2 r=n+h2(g+n)*.85-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h1(g+n+3.1);} else if(d<b) b=d; } return vec3(sqrt(a),sqrt(b)-sqrt(a),id); }
vec3 pick(float s, float d){ float k=clamp(s+(d-.5)*.9,0.,3.); return k<1.?C[0]:k<2.?C[1]:C[2]; }
void main(){
  vec2 px=vec2(floor(v.x*res.x), floor((1.-v.y)*res.y)); float y=px.y-hy+.5; if(y<0.) discard;
  float z=(sy-hy)/y, d=bayer(px), X=(px.x+.5-cx)*z, Z=z*3.+travel;
  vec2 q=vec2(floor(X/3.)*3., floor(Z*14.)/14.); float r=abs(X)/rw; vec3 col;
  float far=smoothstep(3.,9.,z);
  if(r<1.){
    float L=clamp(floor((X/rw+1.)*2.),0.,3.); float fx=fract((X/rw+1.)*2.);
    vec2 slab=vec2(L, floor(Z*.5)); float n=h1(slab+.5);
    vec3 c=vor(vec2(q.x/rw*3.2+slab.x*7., q.y*1.1));
    float tone=.75+n*.75-(1.-smoothstep(0.,.5,c.y))*.3; col=pick(tone,d);
    float crack=step(c.y,.055*min(z,2.5)+.02)*step(.45,c.z);
    col=mix(col, mix(C[3],C[4],step(.5,beat*.8+energy*.3+c.z*.3-.2)), crack*(.42-far*.25)); // dim, so notes stay the brightest thing here
    float seam=fract(Z*.5); if(seam<.035*z||fx<.035*z||fx>1.-.035*z) col=C[7];
    int li=int(L); float g=lane[li]*(1.-smoothstep(1.,4.8,z)); if(g>d*.9) col=mix(col,laneC[li],.62);
    if(kick>.0 && kick*(1.2-abs(z-1.)*.9)>d) col=mix(col,C[5],.55);
    if(od>.5){ float w=fract(Z*.25-time*1.4); if(w<.22&&d<.55) col=mix(col,C[5],.5); }
  } else if(r<1.13){
    float s=fract(Z*.5); col = r>1.1||r<1.02||s<.06*z ? C[7] : mix(C[4],C[5],step(.35,beat)*step(fract(Z*.125-time*.5),.5)); if(od>.5) col=C[5];
  } else {
    if(kind==1){ // neon: a wet black plain with a glowing grid
      vec2 g=abs(fract(vec2(X/64.,Z*.5))-.5); float ln=step(.5-.02*z,g.x)+step(.5-.03*z,g.y);
      col=pick(.3+h1(floor(q/vec2(9.,.3)))*.8,d); if(ln>0.) col=mix(C[3],C[4],beat); 
      float refl=step(.82,h1(vec2(floor(X/9.),floor(Z*3.)))); col=mix(col,C[3],refl*.45);
    } else if(kind==2){ // frost: drifted snow over blue ice
      vec3 c=vor(vec2(q.x/70.,q.y*.45)); float s=1.1+c.z*1.1+sin(q.x*.03+q.y*1.3)*.5; col=pick(s,d);
      if(c.y<.05*min(z,2.)) col=C[3]; if(h1(q+.7)>.985-energy*.01) col=C[5];
    } else if(kind==3){ // marigold: a carpet of petals
      vec3 c=vor(vec2(q.x/15.,q.y*2.1)); col = c.z<.34?C[3]:c.z<.72?C[4]:c.z<.9?C[5]:C[2]; if(c.x>.5) col*=.72; if(c.y<.12*min(z,2.)) col=C[0];
    } else { // inferno: rock plates floating on lava
      vec3 c=vor(vec2(q.x/46.,q.y*.62)); float m=.10+.10*low+.05*sin(time*2.+c.z*9.); col=pick(.45+c.z*1.5,d);
      if(c.y<m+.07) col=C[7]; if(c.y<m) col=mix(C[3],C[4],step(d,beat*.6+.35)); if(c.y<m*.4) col=C[5];
    }
    float sh=smoothstep(1.13,1.5,r); if(sh<d*.8) col*=.45;
  }
  for(int i=0;i<6;i++){ vec4 g=ring[i]; if(g.z<=0.) continue; vec2 e=vec2(X-g.x,(z-1.)*(sy-hy)*1.25); float R=g.w, l=length(e); if(l<R && l>R-10.*g.z-1. && g.z>d*.75) col=ringC[i]; }
  if(far>d) col=mix(col,C[6],.8);
  o=vec4(col,1);
}`;

const POST = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 res, shake; uniform float ab, sat, scan, scale; uniform vec4 flash, wave; uniform vec3 grade;
void main(){
  vec2 px=v*res; vec2 q=px;
  if(wave.z>0.){ vec2 e=floor(px)-wave.xy; float l=length(e), k=l-wave.w; if(abs(k)<9.) q-=normalize(e+.01)*floor(wave.z*4.*(1.-abs(k)/9.)+.5); }
  q=(floor(q+shake)+.5)/res; float a=floor(ab+.5)/res.x;
  vec3 c=vec3(texture(t,q+vec2(a,0)).r, texture(t,q).g, texture(t,q-vec2(a,0)).b);
  float g=dot(c,vec3(.3,.55,.15)); c=mix(vec3(g)*vec3(.75,.8,1.),c,sat); c*=grade;
  vec2 e=v-.5; c*=1.-smoothstep(.42,.95,length(e))*.55;
  if(scale>2.5) c*=1.-scan*step(scale-1.05,mod(gl_FragCoord.y,scale));
  o=vec4(mix(c,flash.rgb,flash.a),1);
}`;

export class GL {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', desynchronized: true }));
    if (!gl) throw new Error('This browser has WebGL2 turned off, and the game needs it to draw.');
    this.canvas = canvas; this.spr = this.program(VS, FS); this.gnd = this.program(FULL, GROUND); this.pst = this.program(FULL, POST);
    this.max = 6000; this.f32 = new Float32Array(this.max * 6 * 5); this.u8 = new Uint8Array(this.f32.buffer); this.n = 0;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, this.f32.byteLength, gl.DYNAMIC_DRAW);
    const at = (n, s, ty, norm, off) => { const l = gl.getAttribLocation(this.spr.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, ty, norm, 20, off); };
    at('p', 2, gl.FLOAT, false, 0); at('uv', 2, gl.FLOAT, false, 8); at('c', 4, gl.UNSIGNED_BYTE, true, 16);
    this.tri = gl.createVertexArray(); gl.bindVertexArray(this.tri); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const p of [this.gnd, this.pst]) { const l = gl.getAttribLocation(p.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); }
    this.white = this.texture(1, 1, new Uint8Array([255, 255, 255, 255])); this.fbo = gl.createFramebuffer(); this.tex = this.white;
  }
  program(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  texture(w, h, bytes = null) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { t, w, h };
  }
  fromPx(px) { return this.texture(px.w, px.h, px.bytes); }
  update(tex, px) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, tex.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, px.w, px.h, gl.RGBA, gl.UNSIGNED_BYTE, px.bytes); }
  free(tex) { if (tex) this.gl.deleteTexture(tex.t); }
  resize(W, H, scale) {
    const gl = this.gl; this.W = W; this.H = H; this.scale = scale; this.canvas.width = W * scale; this.canvas.height = H * scale;
    this.free(this.scene); this.scene = this.texture(W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.scene.t, 0);
  }
  begin(c = [0, 0, 0]) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.W, this.H); gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  flush() {
    if (!this.n) return; const gl = this.gl; gl.useProgram(this.spr.p); gl.uniform2f(this.spr.u.res, this.W, this.H); gl.bindTexture(gl.TEXTURE_2D, this.tex.t);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f32, 0, this.n * 5); gl.drawArrays(gl.TRIANGLES, 0, this.n); this.n = 0;
  }
  vert(x, y, u, v, c, a) { const i = this.n * 5, f = this.f32, b = this.u8, k = i * 4 + 16; f[i] = x; f[i + 1] = y; f[i + 2] = u; f[i + 3] = v; b[k] = c[0] * 255; b[k + 1] = c[1] * 255; b[k + 2] = c[2] * 255; b[k + 3] = a * 255; this.n++; }
  // Four corners, flat colour. add = glow.
  quad(x0, y0, x1, y1, x2, y2, x3, y3, c, a = 1, add = false) {
    if (this.n + 6 > this.max * 6) this.flush(); const v = add ? -2 : -1;
    this.vert(x0, y0, -1, v, c, a); this.vert(x1, y1, -1, v, c, a); this.vert(x2, y2, -1, v, c, a); this.vert(x0, y0, -1, v, c, a); this.vert(x2, y2, -1, v, c, a); this.vert(x3, y3, -1, v, c, a);
  }
  rect(x, y, w, h, c, a = 1, add = false) { x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h); this.quad(x, y, x + w, y, x + w, y + h, x, y + h, c, a, add); }
  sprite(tex, x, y, w = tex.w, h = tex.h, { sx = 0, sy = 0, sw = tex.w, sh = tex.h, c = [1, 1, 1], a = 1, flip = false } = {}) {
    if (tex !== this.tex || this.n + 6 > this.max * 6) { this.flush(); this.tex = tex; }
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    let u0 = sx / tex.w, u1 = (sx + sw) / tex.w; const v0 = sy / tex.h, v1 = (sy + sh) / tex.h; if (flip) [u0, u1] = [u1, u0];
    this.vert(x, y, u0, v0, c, a); this.vert(x + w, y, u1, v0, c, a); this.vert(x + w, y + h, u1, v1, c, a); this.vert(x, y, u0, v0, c, a); this.vert(x + w, y + h, u1, v1, c, a); this.vert(x, y + h, u0, v1, c, a);
  }
  uniforms(prog, vals) {
    const gl = this.gl; gl.useProgram(prog.p);
    for (const [k, v] of Object.entries(vals)) { const l = prog.u[k]; if (!l) continue; if (k === 'kind') gl.uniform1i(l, v); else if (typeof v === 'number') gl.uniform1f(l, v); else if (k === 'lane') gl.uniform1fv(l, v); else if (k === 'C' || k === 'ringC' || k === 'laneC') gl.uniform3fv(l, v); else if (k === 'ring') gl.uniform4fv(l, v); else gl['uniform' + v.length + 'fv'](l, v); }
  }
  ground(vals) { this.flush(); const gl = this.gl; this.uniforms(this.gnd, { res: [this.W, this.H], ...vals }); gl.bindVertexArray(this.tri); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  present(vals) {
    this.flush(); const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.BLEND);
    this.uniforms(this.pst, { res: [this.W, this.H], scale: this.scale, ...vals }); gl.bindTexture(gl.TEXTURE_2D, this.scene.t); gl.bindVertexArray(this.tri); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
