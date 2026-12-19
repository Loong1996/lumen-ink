// The layer occupies a slab between the ridges. Integrate only as far as
// the nearest solid surface. Noise is sampled in the valley's coordinates
// so a reverse scroll sees the same cloud banks at the same depth.
export const cloudSea = `
  uniform sampler2D uDepth;
  uniform float uHeightScale;
  uniform float uSpread;
  varying vec3 vSight;
  varying vec2 vClip;

  vec3 valleyMist(vec3 color,vec3 ray,float distanceToRock,float jitter,float glow) {
    vec3 origin = cameraPosition;
    origin.y /= uHeightScale;
    ray.y /= uHeightScale;
    float end=min(distanceToRock,78.);
    float finish=origin.y+end*ray.y;
    if(min(origin.y,finish)>30.25 || max(origin.y,finish)<14.0) return color;
    float previous=0.;
    float trans=1.;
    vec3 mist=vec3(0.);
    vec2 wind=vec2(.145*uTime,.039*uTime);
    for (int i=0;i<STEPS;i++) {
      float u=(float(i)+1.)/float(STEPS);
      if (previous>=end) break;
      float next=78.*u*(.33+.67*u);
      float stepSize=next-previous;
      float through=min(end,next)-previous;
      float t=previous+(.5+.11*jitter)*through;
      previous=next;
      vec3 p=origin+ray*t;
      if(p.y>30.25||p.y<14.) continue;
      float lod=max(.2,log2(.67*stepSize));
      vec2 q=p.xz+wind;
      vec4 coarse=textureLod(uNoise,q*.012,lod);
      vec4 billow=textureLod(uNoise,q*.029+.052*(coarse.rg-.5)+vec2(.0,.11),lod+.9);
      float shape=coarse.r*.58+billow.r*.42;
      float rise = sin(.221*q.x+.141*q.y)+1.17*sin(.08*q.x-.21*q.y);
      float crest = 24.7 + 17.*(shape-.5) + 3.6*(billow.g-.5) + rise;
      float underneath=19.2+(coarse.g-.5)*6.+.67*rise;
      float width=stepSize*(.29+.58*abs(ray.y));
      float body = smoothstep(underneath-1.7-width,underneath+1.6+width,p.y)
                  *(1.-smoothstep(crest-2.8-width,crest+1.1+width,p.y));
      float channel=(1.-smoothstep(-42.,-22.,p.z))*(1.-smoothstep(46.,78.,t));
      float bank=p.x/uSpread;
      channel*=.1+.9*smoothstep(4.,13.,abs(bank-8.)+.41*abs(p.z+27.));
      // The wooded shoulder is exposed to the wind. Keep a gap along it.
      channel*=.13+.87*smoothstep(2.,10.,abs(bank+.54*p.z+.56));
      channel*=.3+.7*smoothstep(.29,.57,shape);
      body*=smoothstep(14.,18.,p.y)*(1.-smoothstep(26.,30.25,p.y));
      float thickness=body*channel*smoothstep(2.,9.,t)*(.1+.36*smoothstep(.26,.72,shape));
      float opacity = 1.-exp(-through*thickness);
      float light = smoothstep(-6.,.51,p.y-crest) + .31*(billow.g-.5);
      vec3 pearl=mix(vec3(.286,.401,.475),vec3(.753,.806,.813),light);
      pearl+=glow*light*vec3(.29,.225,.147);
      pearl=mix(vec3(.915,.911,.869),pearl,uNight);
      mist+=trans*opacity*pearl;
      trans*=1.-opacity;
      if(trans<.013)break;
    }
    return color*trans + mist;
  }

  vec3 atmosphere(vec3 color,vec2 uv,vec2 sampleAt,vec3 wash,float value,float saturation,float disc,float jitter) {
    vec3 ray=normalize(vSight);
    float z=texture2D(uDepth,sampleAt).x;
    float eyeDistance = vClip.x / (2.*z-1.+vClip.y);
    float depth=eyeDistance*length(vSight);
    float lunar=length((uv-uSun)*vec2(uAspect,1.));
    float glow=exp(-lunar*4.7);
    vec3 lit;
    if(z>.999999) {
      // Keep stars in the celestial sphere rather than on the moving paper.
      vec2 direction=vec2(atan(ray.x,-ray.z),asin(clamp(ray.y,-1.,1.)));
      vec3 sky=mix(vec3(.304,.411,.491),vec3(.022,.045,.109),smoothstep(-.08,.3,ray.y));
      vec4 vapour=textureLod(uNoise,direction*vec2(.42,1.4)+vec2(uTime*.0018,0.),0.);
      sky+=.107*(vapour.r-.5)+.033*(vapour.g-.5);
      sky+=stars(direction*33.)*vec3(.82,.858,.934)*(1.-glow)*smoothstep(.005,.29,ray.y);
      lit=sky+glow*vec3(.44,.42,.339);
    } else {
      vec3 stone=mix(vec3(.035,.067,.105),vec3(.505,.622,.703),pow(max(value,.0),1.14));
      float distanceFade=smoothstep(18.,105.,depth);
      lit=mix(stone,vec3(.402,.507,.598),.63*distanceFade);
      lit+=glow*vec3(.118,.117,.081)*value;
    }
    lit=mix(lit,wash,max(saturation,disc*smoothstep(.085,.17,wash.r-wash.b)));
    return mix(color,valleyMist(lit,ray,depth,jitter,glow),uHigh);
  }
`;
