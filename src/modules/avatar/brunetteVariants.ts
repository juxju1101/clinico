import type { AvatarScene } from "@met4citizen/talkinghead";

export const BRUNETTE_ADULT_URL = '/avatars/brunette.glb';
export const BRUNETTE_CHILD_URL = '/avatars/brunette.glb?variant=child';
export const BRUNETTE_OLDER_URL = '/avatars/brunette.glb?variant=older';

export const BRUNETTE_CHILD_MIN_AGE = 1;
export const BRUNETTE_OLDER_MIN_AGE = 50;

type BrunetteVariant = 'child' | 'adult' | 'older';

const OUTFIT_COLORS = {
  child: [0x72b9aa, 0x345989, 0xf5e8cf],
  adult: [0x353e64, 0x2b2c36, 0x3a3941],
  older: [0x9a7962, 0x504943, 0x59433d],
} as const;

const CLOTHING_MESHES = ['Wolf3D_Outfit_Top', 'Wolf3D_Outfit_Bottom', 'Wolf3D_Outfit_Footwear'] as const;

const TOP_PATTERN = {
  child: `
    float hem = 1.0 - smoothstep(1.151, 1.165, outfitPosition.y);
    diffuseColor.rgb *= 1.0 - 0.16 * hem;

    vec2 patchPosition = vec2(outfitPosition.x + 0.048, outfitPosition.y - 1.397);
    float angle = atan(patchPosition.x, patchPosition.y + 0.00001);
    float point = 1.0 - abs(fract(angle * 0.795775 + 0.5) * 2.0 - 1.0);
    float starRadius = mix(0.012, 0.026, point);
    float patchMask = 1.0 - smoothstep(starRadius - 0.0015, starRadius, length(patchPosition));
    patchMask *= smoothstep(0.045, 0.085, outfitPosition.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.89, 0.61, 0.14), patchMask);
  `,
  older: `
    float front = smoothstep(0.035, 0.081, outfitPosition.z);
    float placket = 1.0 - smoothstep(0.013, 0.02, abs(outfitPosition.x));
    float rib = 0.95 + 0.05 * cos(outfitPosition.x * 1100.0);
    diffuseColor.rgb *= rib * (1.0 - 0.2 * front * placket);
    float buttonY = (fract((outfitPosition.y - 1.157) / 0.067) - 0.5) * 0.067;
    float button = front * (1.0 - smoothstep(0.003, 0.005, length(vec2(outfitPosition.x, buttonY))));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.085, 0.05), button * 0.8);
  `,
};

export function styleBrunetteVariant(scene: AvatarScene, variant: BrunetteVariant): void {
  const child = variant === 'child';
  const older = variant === 'older';
  if (child) scene.getObjectByName('Head')?.scale.multiplyScalar(1.12);

  scene.traverse((object) => {
    const { name, material, geometry } = object;
    if (child && name === 'Wolf3D_Glasses') object.visible = false;
    if (child && name === 'Wolf3D_Hair' && geometry) {
      // Compress the long sections toward the jaw while keeping the crown and fringe.
      const positions = geometry.getAttribute('position');
      const fringeHeight = 1.65;
      for (let index = 0; index < positions.count; index++) {
        const originalY = positions.getY(index);
        if (originalY >= fringeHeight) continue;
        const y = fringeHeight - (fringeHeight - originalY) * 0.4;
        positions.setY(index, y);

        // Feather the tuck into the crown and fringe. The ears sit forward of this plane.
        const side = Math.min(1, Math.max(0, (Math.abs(positions.getX(index)) - 0.052) / 0.019));
        const belowTemple = Math.min(1, (fringeHeight - y) / 0.016);
        const z = positions.getZ(index);
        positions.setZ(index, z - Math.max(0, z + 0.026) * side * belowTemple);
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
    if (child && name === 'Wolf3D_Outfit_Top' && geometry) {
      // Add ease through the torso below the shoulders, keeping the animated sleeves in place.
      const positions = geometry.getAttribute('position');
      for (let index = 0; index < positions.count; index++) {
        const x = positions.getX(index);
        const y = positions.getY(index);
        const ease = Math.min(1, Math.max(0, (1.42 - y) / 0.16))
          * Math.min(1, Math.max(0, (0.24 - Math.abs(x)) / 0.08));
        positions.setX(index, x * (1 + ease * 0.2));
        const z = positions.getZ(index);
        positions.setZ(index, 0.035 + (z - 0.035) * (1 + ease * 0.25));
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
    if (!material) return;
    const clothingIndex = CLOTHING_MESHES.findIndex((mesh) => mesh === name);
    if (clothingIndex !== -1) {
      material.map = null;
      material.roughnessMap = null;
      material.metalnessMap = null;
      material.normalMap = null;
      material.color.setHex(OUTFIT_COLORS[variant][clothingIndex]);
      material.metalness = 0;
      material.roughness = 0.88;

      if (clothingIndex === 0 && variant !== 'adult') {
        material.customProgramCacheKey = () => `brunette-outfit-${variant}`;
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = 'varying vec3 outfitPosition;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n outfitPosition = position;',
          );
          shader.fragmentShader = 'varying vec3 outfitPosition;\n' + shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n' + TOP_PATTERN[variant],
          );
        };
      }
    }
    if (older && name === 'Wolf3D_Hair') {
      material.map = null;
      material.color.setHex(0xa8a5a3);
      material.roughness = 0.88;
    }
    if (older && name === 'Wolf3D_Head') {
      material.roughness = 0.87;
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = 'varying vec3 brunetteFacePosition;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n brunetteFacePosition = position;',
        );
        shader.fragmentShader = `varying vec3 brunetteFacePosition;
          float brunetteCrease(float distanceFromLine, float width) {
            return 1.0 - smoothstep(0.0, width, abs(distanceFromLine));
          }
        ` + shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          // Bind-pose coordinates keep the creases attached during speech and expressions.
          vec3 face = brunetteFacePosition;
          float x = abs(face.x);
          float front = smoothstep(0.053, 0.091, face.z);
          float foreheadMask = 1.0 - smoothstep(0.036, 0.062, x);
          float forehead = foreheadMask * (
            0.66 * brunetteCrease(face.y - (1.663 + 2.4 * face.x * face.x), 0.00145)
            + 0.56 * brunetteCrease(face.y - (1.672 + 1.8 * face.x * face.x), 0.0015)
            + 0.42 * brunetteCrease(face.y - (1.681 + 1.4 * face.x * face.x), 0.00135)
          );
          float eyeMask = smoothstep(0.047, 0.054, x) * (1.0 - smoothstep(0.073, 0.084, x));
          float eyeDistance = x - 0.051;
          float eyeLines = eyeMask * (
            brunetteCrease(face.y - (1.629 - 0.34 * eyeDistance), 0.00145)
            + 0.80 * brunetteCrease(face.y - (1.626 - 0.65 * eyeDistance), 0.0017)
            + 0.62 * brunetteCrease(face.y - (1.624 - 0.98 * eyeDistance), 0.00155)
          );
          float lowerEyeMask = smoothstep(0.015, 0.026, x) * (1.0 - smoothstep(0.051, 0.063, x));
          float lowerEyeCurve = 11.0 * (x - 0.034) * (x - 0.034);
          float lowerEyeLines = lowerEyeMask * (
            brunetteCrease(face.y - (1.609 + lowerEyeCurve), 0.0019)
            + 0.62 * brunetteCrease(face.y - (1.602 + lowerEyeCurve), 0.00145)
          );
          float cheekMask = smoothstep(1.558, 1.571, face.y) * (1.0 - smoothstep(1.596, 1.61, face.y));
          float smileLines = cheekMask * brunetteCrease(x - (0.026 + 0.38 * (1.61 - face.y)), 0.0026);
          float mouthCornerMask = smoothstep(1.532, 1.545, face.y) * (1.0 - smoothstep(1.562, 1.57, face.y));
          float mouthCornerFolds = mouthCornerMask * brunetteCrease(
            x - (0.032 + 0.23 * (1.56 - face.y)), 0.0021
          );
          float creaseShadow = 0.38 * forehead + 0.40 * eyeLines + 0.40 * lowerEyeLines
            + 0.39 * smileLines + 0.29 * mouthCornerFolds;
          diffuseColor.rgb *= 1.0 - front * min(creaseShadow, 0.58);
        `);
      };
    }
  });
}
