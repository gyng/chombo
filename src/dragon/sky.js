// The sky, on its own very small canvas behind the title. The browser enlarges it for free.
const COMMON = `precision highp float;varying vec2 v;uniform float time,flash,roar,ratio,show;uniform vec2 look,head,bolt,moon;uniform vec3 moonlight,deep,glow,rimA,rimB,night;uniform sampler2D grain;
  float b2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(grain,(i+f+.5)/256.).r;}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(7.3,1.7);a*=.5;}return s;}`;
const BOLT = "float bx=bolt.x+(fbm(vec2(p.y*5.+bolt.y,bolt.y))-.5)*.5,bw=abs(p.x-bx);";
const END = (steps) => `col=pow(max(col,0.),vec3(.52));vec2 g=gl_FragCoord.xy;float dith=b2(g*.5)*.25+b2(g);${steps}if(dith>=show)col=night;gl_FragColor=vec4(col,1.);}`;
const SKIES = {
  real: `void main(){vec2 p=(v-.5)*vec2(ratio,1.);vec2 q=p*2.6+look*.12+vec2(0.,time*.12);float w=fbm(q+vec2(time*.03,0.));float c=fbm(q*1.5+w*1.8+vec2(0.,time*.1)),c2=fbm(q*1.5+w*1.8+vec2(-.12,time*.1+.14));
    float edge=max(c-c2,0.)*3.2,dens=smoothstep(.28,.78,c);vec3 col=deep*(.12+.8*dens*dens)*(.35+.6*v.y);
    col+=mix(rimA,rimB,smoothstep(-.25,.25,p.x))*edge*(.05+flash*1.)*.8;float d=length(p-head);col+=glow*exp(-d*3.6)*(.02+.1*dens)*(.6+roar*5.);
    ${BOLT}col+=(vec3(.75,.85,1.)*smoothstep(.012,.0,bw)*2.+rimA*exp(-bw*16.)*.7)*flash*smoothstep(-.1,.2,p.y+bolt.y*.02);col+=vec3(.5,.6,1.)*flash*dens*.18;
    col+=glow*smoothstep(.1,-.55,p.y)*dens*.03;col=col/(1.+col*.55);col+=(h(v*913.+fract(time))-.5)*.0012;${END("")}`,
  pixel: `void main(){vec2 p=(v-.5)*vec2(ratio,1.);float d=length(p-head);${BOLT}vec2 mp=(moon-.5)*vec2(ratio,1.),e=p-mp;float r=length(e),R=.148;float disc=1.-smoothstep(R-.004,R,r);
    vec3 col=mix(deep*.16,deep*1.3+moonlight*.03,smoothstep(.55,-.2,p.y))*.75;col+=moonlight*(exp(-max(r-R,0.)*8.)*.13+exp(-max(r-R,0.)*30.)*.16);
    vec2 sg=floor(v*vec2(ratio,1.)*170.);float st=h(sg);if(st>.9965)col+=(1.-disc)*smoothstep(-.05,.3,p.y)*(.35+.65*sin(time*2.+st*900.)*sin(time*2.+st*900.))*vec3(.8,.9,1.);
    if(disc>0.){float mare=fbm(e*13.+3.);vec3 face=moonlight*(.62+.28*smoothstep(.62,.35,mare)-.25*smoothstep(-.02,.16,length(e-vec2(-.05,.05))-.06));col=mix(col,face*2.3+.08,disc);}
    vec2 cq=vec2(p.x*2.6+time*.035+look.x*.1,p.y*8.5);float cl=smoothstep(.5,.72,fbm(cq)+.12*smoothstep(.1,-.2,p.y)),ce=smoothstep(.5,.72,fbm(cq+vec2(.1,.35)));float by=exp(-r*4.5);col=mix(col,deep*.42+moonlight*(.012+by*1.3*max(cl-ce,0.)+by*.07),cl*mix(.75,.4,disc));
    for(int i=0;i<3;i++){float f=float(i),x=p.x*(3.4-f*.75)+f*7.3+look.x*(.05+f*.07)+time*.006*(1.+f);float ridge=-.02-f*.062+(abs(fract(n(vec2(x,f))*1.7+x*.35)-.5)*.16+n(vec2(x*6.,f+4.))*.045)*(1.+f*.1);float inside=smoothstep(.003,-.003,p.y-ridge);if(inside<=0.)continue;vec3 hill=mix(deep*.62+moonlight*.07,deep*.1,(f+1.)/3.);hill+=moonlight*.1*smoothstep(.0,-.1,p.y-ridge)*fbm(vec2(p.x*5.+time*.06*(f+1.),p.y*16.));hill+=moonlight*.16*smoothstep(.012,.0,ridge-p.y)*by;col=mix(col,hill,inside);}
    col+=(vec3(.75,.85,1.)*smoothstep(.012,.0,bw)*2.)*flash*smoothstep(-.1,.2,p.y)*(1.-disc)+vec3(.4,.5,.9)*flash*.15*(cl+.3);col+=glow*roar*.12*exp(-d*2.5);col=col/(1.+col*.35);
    ${END("col=floor(col*11.+b2(g*.25)*.0625+b2(g*.5)*.25+b2(g))/11.;")}`,
};
const NAMES = "time flash roar ratio show look head bolt moon moonlight deep glow rimA rimB night grain".split(" ");

/** `night` is the page's own color, which the sky dissolves in from. */
export function mountSky(canvas, night) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
  if (!gl) throw new Error("No WebGL for the sky");
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // Random numbers to make clouds from. Looking them up is much cheaper than working them out.
  let seed = 9;
  const grain = Uint8Array.from({ length: 65536 }, () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) & 255);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, grain);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, name, value);

  const programs = {};
  const compile = (which) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}"], [gl.FRAGMENT_SHADER, COMMON + SKIES[which]]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    return { program, at: null };
  };
  let worn = "none";
  return {
    wear(which) {
      worn = which;
      if (which !== "none") programs[which] ??= compile(which);
    },
    async ready() {
      if (worn === "none" || !parallel) return;
      while (!gl.getProgramParameter(programs[worn].program, parallel.COMPLETION_STATUS_KHR)) await new Promise((go) => setTimeout(go, 10));
    },
    draw(values) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (worn === "none") {
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      const sky = programs[worn];
      gl.useProgram(sky.program);
      if (!sky.at) {
        if (!gl.getProgramParameter(sky.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(sky.program));
        sky.at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(sky.program, name)]));
        gl.uniform1i(sky.at.grain, 0);
        gl.uniform3f(sky.at.night, ...night);
      }
      for (const [name, value] of Object.entries(values)) {
        const at = sky.at[name];
        if (typeof value === "number") gl.uniform1f(at, value);
        else if (Array.isArray(value)) gl.uniform2f(at, ...value);
        else gl.uniform3f(at, value.r, value.g, value.b);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    close() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
