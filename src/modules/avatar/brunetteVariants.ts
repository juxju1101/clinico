import type { AvatarScene } from "@met4citizen/talkinghead";

export const BRUNETTE_CHILD_URL = '/avatars/brunette.glb?variant=child';
export const BRUNETTE_OLDER_URL = '/avatars/brunette.glb?variant=older';

export const BRUNETTE_CHILD_MIN_AGE = 1;
export const BRUNETTE_OLDER_MIN_AGE = 50;

export function styleBrunetteVariant(scene: AvatarScene, child: boolean): void {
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
    if (!material) return;
    if (child && name === 'Wolf3D_Outfit_Top') material.color.setHex(0xb4d6ed);
    if (!child && name === 'Wolf3D_Hair') {
      material.map = null;
      material.color.setHex(0xa8a5a3);
      material.roughness = 0.88;
    }
    if (!child && name === 'Wolf3D_Head') {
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
