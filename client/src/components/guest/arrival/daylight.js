import * as T from "three";

// Calibrated once against the aerial lighting study. Bake coordinates belong
// to the model, never the guest's lens or current browser size.
function projector(eye, look, fov, aspect) {
  const camera = new T.PerspectiveCamera(fov, aspect, 0.1, 1200);
  camera.position.fromArray(eye);
  camera.lookAt(...look);
  camera.updateMatrixWorld();
  return new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
}

const aerial = projector([0, 117.67368, 155.76463], [0, 25.79305, -8.70611], 42.39605, 1600 / 820);

const lighting = `
  uniform sampler2D survey, elevation;
  uniform mat4 surveyCamera;
  varying vec3 sitePoint;
  vec3 daylight(vec3 base) {
    if(cameraPosition.y<1.75 || sitePoint.z>57.) return base;
    vec4 q=surveyCamera*vec4(sitePoint,1.);
    vec2 uv=q.xy/q.w*.5+.5;
    vec2 edge=min(uv,1.-uv);
    float bounds=smoothstep(.002,.056,min(edge.x,edge.y));
    float height=cameraPosition.y;
    float above=smoothstep(8.,44.,height);
    float x=abs(sitePoint.x), y=sitePoint.y, z=sitePoint.z;
    float front=(1.-smoothstep(3.7,6.,z))*smoothstep(-6.,-2.,z);
    uv.y-=front*(1.-smoothstep(0.,26.7,y))*.013;
    // Keep the outer stone returns inside their own silhouettes.
    uv.x+=front*(uv.x-.5)*mix(.014,-.003,smoothstep(34.,74.,x));
    vec3 sunlit=texture2D(survey,uv,-.26).rgb;
    float street=smoothstep(41.,47.,z-.053*sitePoint.x);
    vec3 result=mix(base,sunlit,bounds*above*.94*(1.-street));
    if(sitePoint.x<-56. && y>25.46 && z>-.02 && z<.08) return base;
    // Each stone shoulder has two sets of four bays. Match the 4.875 m
    // model pitch to one source bay, including its reveals and lintels.
    if(z>=-.56 && z<-.01 && y>5.08 && x>=36. && x<75.1) {
      float u=(x-36.)/4.875;
      float band=4.-abs(4.-u);
      float column=sitePoint.x<0. ? 373.-83.*band : 1610.+83.*band;
      float row=210.+(23.65-y)*17.04;
      vec3 stone=texture2D(elevation,vec2(column/1983.,1.-row/793.)).rgb;
      result=mix(base,stone*vec3(.89,.957,1.),.88*smoothstep(2.,12.,height));
    }
    // Map the curved ribbon by its actual width, without projecting any
    // garden or other floors onto the glass. Keep the live specular term.
    if(x<=36.01 && z>=-1.33 && z<3.92 && y>=6. && y<27.3) {
      float u=.5+sitePoint.x*(.307/36.);
      float row=144.+(27.23-y)*17.29;
      vec3 glass=texture2D(elevation,vec2(u,1.-row/793.),-.17).rgb;
      // Hold the reflected garden until the canopy blocks the upper floors.
      float amount=(.69+.16*smoothstep(3.,10.,height))*smoothstep(1.75,3.2,height);
      result=mix(base,glass*vec3(.97,.99,1.04),amount);
    }
    return result;
  }`;

export function applyDaylight(studio, maps, groups) {
  const owned = new Set(Object.values(studio.m));
  const uniforms = {
    elevation: { value: maps.elevation },
    survey: { value: maps["court-day"] },
    surveyCamera: { value: aerial },
  };
  for (const group of groups)
    group.traverse((obj) => {
      if (!obj.isInstancedMesh) return;
      const mat = obj.material;
      if (!owned.has(mat) || mat.transparent || mat.alphaTest || mat.isMeshBasicMaterial) return;
      owned.delete(mat);
      const prior = mat.onBeforeCompile;
      const key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = () => "arrival-daylight:" + key;
      mat.onBeforeCompile = function (shader, renderer) {
        prior.call(this, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        const project = "#include <project_vertex>";
        const assign = `
        #ifdef USE_INSTANCING
          sitePoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
          sitePoint=(modelMatrix*vec4(position,1.)).xyz;
        #endif
      `;
        shader.vertexShader =
          "varying vec3 sitePoint;\n" +
          (mat.isShaderMaterial
            ? shader.vertexShader.replace(/void main\(\)\s*\{/, "void main(){\n" + assign)
            : shader.vertexShader.replace(project, project + "\n" + assign));
        const finish = mat.isShaderMaterial ? "#include <colorspace_fragment>" : "#include <fog_fragment>";
        shader.fragmentShader =
          lighting +
          "\n" +
          shader.fragmentShader.replace(finish, finish + "\n gl_FragColor.rgb=daylight(gl_FragColor.rgb);");
      };
    });
}
