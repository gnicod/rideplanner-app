import * as THREE from 'three'
import { hillsideMarks } from '@terrae/engine/scene-kit'
import { groundProfile, type REGIONAL_GROUND } from './regional-ground'

type Pattern = (typeof REGIONAL_GROUND)[keyof typeof REGIONAL_GROUND]['pattern']

// The atlas replaces the generic land wash. All three samples are
// independent, so the GPU can filter the three scales together.
const patterns: Record<Pattern, string> = {
  alpine: `
    m = max(m, grade * (.35 + .57 * shale));
    turf = mix(turf, accent, .22 * ledge * grade);`,
  pasture: `
    turf = mix(turf, accent, .42 * smoothstep(.57,.68,rock.r) * (1.-grade));
    // Dry-stone boundaries and darker hedges between grazed plots.
    // Tilt the parcels with the hillside, fading markings below pixel size.
    vec2 acres=mat2(.0078,-.0031,.0024,.0064)*p.xz+vec2(.0013,.0009)*p.y;
    acres += .145*(mass.rg-.5);
    vec2 width=fwidth(acres);
    vec2 border=abs(fract(acres+.5)-.5);
    vec2 distanceToEdge=smoothstep(vec2(.003),vec2(.016)+width,border);
    float edge=(1.-min(distanceToEdge.x,distanceToEdge.y))*(1.-smoothstep(.015,.085,max(width.x,width.y)));
    float hay=fract(dot(floor(acres),vec2(.3247,.731)));
    float plot=(1.-grade)*smoothstep(42.,135.,length(vViewPosition))*(1.-smoothstep(.08,.33,max(width.x,width.y)));
    vec3 parcel=mix(vec3(.58,.78,.82),vec3(1.46,1.18,.74),hay);
    parcel=mix(parcel,vec3(.18,.37,.31),edge);
    base*=mix(vec3(1.),parcel,plot*.91);
    turf*=mix(vec3(1.),parcel,plot*.8);
    m *= .28 + .72 * grade;`,
  chalk: `
    m = max(m, grade * (.56 + .4 * shale));
    turf = mix(turf, accent, .22 * drypatch);`,
  moor: `
    float heath = smoothstep(.56,.64,.48 * rock.r + .39 * tuft.r + .13 * mass.g);
    turf = mix(turf, accent, heath * .86);`,
  basalt: `
    m = max(m, .91 * smoothstep(.656,.698,broken + grade * .105));
    m = max(m, 1. - smoothstep(.037,.145,base.g));`,
  lava: `
    m = max(m, .82 * smoothstep(.54,.65,broken + .21 * grade));
    turf = mix(turf, accent, .33 * ledge);
    cover *= 1.-smoothstep(.015,.095,base.g-base.r);`,
  forest: `
    float understory = smoothstep(.56,.632,.41 * rock.r + .38 * tuft.r + .21 * mass.g);
    turf = mix(turf, accent, .79 * understory);`,
  sandstone: `
    turf = mix(turf, accent, smoothstep(.68,.75,tuft.r*.38+rock.r*.62)*.56);
    m = max(m, .8 * grade + ledge * .19);
    stone *= mix(vec3(1.),vec3(1.16,.83,.76),ledge);`,
  dune: `
    float wind = dot(p.xz,vec2(.29,.18)) + 1.25*rock.r;
    float ripple = abs(fract(wind)-.5);
    float band = (1.-smoothstep(.055,.25,ripple)) * (1.-smoothstep(.16,.55,fwidth(wind)));
    turf = mix(turf, accent, .34 * band);
    // Keep the planted banks of the Nile green.
    cover *= smoothstep(.015,.17,base.r-base.g);
    m *= grade;`,
  terrace: `
    float tier = .24*p.y + .09*rock.r;
    float edge = smoothstep(.27,.46,abs(fract(tier)-.5)) * (1.-smoothstep(.13,.54,fwidth(tier)));
    turf = mix(turf,accent,.65*edge*smoothstep(.22,.51,mass.r));
    m *= grade;`,
  agave: `
    // The individual plants take over from painted rows near the rider.
    float stripe = dot(p.xz,vec2(.063,.13))+.07*p.y;
    float visible = 1.-smoothstep(.18,.64,fwidth(stripe));
    float row = mix(.45,smoothstep(.2,.47,abs(fract(stripe)-.5)),visible);
    float plot = smoothstep(125.,235.,length(vViewPosition))*(1.-grade)*smoothstep(.37,.70,mass.r);
    base=mix(base,accent,plot*(.26+.67*row));`,
  vine: `
    float stripe = dot(p.xz,vec2(.237,-.095))*fieldScale + .019*p.y;
    float row = (1.-smoothstep(.12,.45,abs(fract(stripe)-.5)))*(1.-smoothstep(.16,.6,fwidth(stripe)));
    turf = mix(turf,accent,row*smoothstep(.23,.44,drift)*(1.-drypatch)*.84);
    m *= .24;`,
  scrub: `
    turf = mix(turf,accent,.61*smoothstep(.59,.71,tuft.r*.56+rock.r*.44));
    m = max(m,.67*grade*shale);`,
  glacier: `
    m = max(m,.85*grade);
    turf = mix(turf,accent,.38*ledge*(1.-grade));`,
  karst: `
    float upland = smoothstep(1180.,1780.,p.y+170.*(mass.r-.5));
    m = max(m,upland*smoothstep(.525,.60,broken+.13*grade));
    base = mix(base,vec3(.066,.133,.037),.49*upland);`,
  steppe: `
    m = max(m,.35+.55*grade);
    turf = mix(turf,accent,.41*smoothstep(.52,.67,tuft.r));`,
  icefield: `
    // Grey till carries no turf. Fine blue seams cross the bare ice.
    float till = smoothstep(-.012,.012,base.b-base.r)*(1.-pale);
    m = max(m,.35+.55*grade);
    turf = mix(turf,accent,.41*smoothstep(.52,.67,tuft.r));
    cover *= 1.-till;
    stone = mix(stone,vec3(dot(stone,vec3(.33)))*vec3(.9,.96,1.1),till);
    float seam = abs(fract(dot(p.xz,vec2(.019,.043))+1.3*mass.r+.34*rock.r)-.5);
    base *= mix(vec3(1.),vec3(.36,.68,.9),pale*(1.-smoothstep(.015,.075,seam))*(1.-smoothstep(.05,.3,fwidth(seam))));`,
  snow: `
    m *= grade;
    turf = mix(turf,accent,.61*tuft.b);
    pale = 0.;`,
}

export function paintHillsides(land: THREE.MeshLambertMaterial, id: string) {
  const profile = groundProfile(id)
  if (!profile) return
  const tex = hillsideMarks()
  land.userData.regionalGround = true
  const key = land.customProgramCacheKey(),
    prev = land.onBeforeCompile
  const ink = profile.colours.map((c) => new THREE.Color(c))
  land.customProgramCacheKey = () => key + '|paint-' + profile.pattern
  land.onBeforeCompile = (sh, r) => {
    prev.call(land, sh, r)
    sh.uniforms.fieldMarks = { value: tex }
    sh.uniforms.fieldPalette = { value: ink }
    sh.uniforms.fieldScale = { value: profile.scale }
    sh.uniforms.fieldCover = { value: profile.cover }
    // Absolute position in the map, independent of start, origin and route.
    // Paint before seasonal snow and before either light or shadow is applied.
    // All three texture projections are affine. Interpolate the two
    // tilted ones across each triangle instead of rotating them per pixel.
    const decl = 'varying vec4 vField, vBrush;\n'
    sh.vertexShader =
      decl + 'uniform float fieldScale;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vField=vec4(position,1.-normal.y);
      vBrush.xy=mat2(.004,-.006,.005,.004)*(position.xz+vec2(-.21,.23)*position.y)*fieldScale;
      vBrush.zw=(position.xz*.107+vec2(.036,.018)*position.y)*fieldScale;`,
      )
    sh.fragmentShader =
      decl +
      'uniform sampler2D fieldMarks; uniform vec3 fieldPalette[5]; uniform float fieldScale, fieldCover;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    {
      vec3 p=vField.xyz;
      vec2 uv=(p.xz+vec2(.075,-.12)*p.y)*fieldScale;
      float grade=smoothstep(.009,.17,vField.w);
      vec4 mass=texture2D(fieldMarks,uv*.00214);
      vec4 rock=texture2D(fieldMarks,vBrush.xy);
      vec4 tuft=texture2D(fieldMarks,vBrush.zw);
      float drift=.42*mass.r+.12*mass.g+.21*rock.r+.16*rock.g+.09*tuft.r;
      float broken=drift+.063*(tuft.b-.5)+.028*(tuft.a-.5);
      float drypatch=smoothstep(.497,.536,broken);
      float beds=p.y+.093*p.x-.048*p.z+6.*mass.r+2.7*rock.r+.75*tuft.r;
      float rib=abs(fract(beds*.11)-.5);
      float ledge=(1.-smoothstep(.07,.24,rib))*(1.-smoothstep(.9,4.2,fwidth(beds)));
      float fleck=.59*rock.g+.31*tuft.g+.10*tuft.b;
      float shale=smoothstep(.54,.635,.72*rock.r+.16*mass.g+.12*tuft.g);
      float bare=smoothstep(.70,.81,broken+.16*grade+.075*ledge+.10*(tuft.b-.5));
      float m=clamp(bare+grade*(.36+.55*shale),0.,1.);
      vec3 turf=mix(fieldPalette[0],fieldPalette[1],.70*drypatch+.30*drift);
      vec3 stone=mix(fieldPalette[2],fieldPalette[3],clamp(.16*shale+.12*ledge+.55*fleck+.24*smoothstep(.43,.50,fleck),.045,.95));
      vec3 base=diffuseColor.rgb;
      float pale=smoothstep(.42,.79,min(base.g,base.b));
      vec3 accent=fieldPalette[4];
      float cover=fieldCover;
      ${patterns[profile.pattern]}
      vec3 dabs=mix(mix(base,turf,cover),stone,m);
      // Blue holds broad cuts, alpha the much finer seed heads. As the
      // mip chain averages them out, return to the regional base colour.
      float marks=dot(vec3(tuft.ba,rock.b)-.5,vec3(.48,.43,.21));
      float tips=smoothstep(.65,.88,tuft.a);
      vec3 brush=vec3(.975)+vec3(1.13,.97,.68)*marks+vec3(.31,.22,.11)*tips;
      dabs*=max(vec3(.34),brush)*(.91+.17*drypatch);
      dabs=mix(dabs,base,.22*grade);
      float cut=smoothstep(.25,.36,fleck);
      dabs*=mix(vec3(.64,.78,1.04),vec3(1.),mix(1.,cut,m));
      diffuseColor.rgb=mix(dabs,base,.93*pale);
    }`,
      )
  }
  return tex
}
