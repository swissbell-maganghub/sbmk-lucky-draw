"use client";
import React, { useEffect, useRef } from "react";
import * as THREE from "three";

export function StageThreeBg({ warp = 0.08 }: { warp?: number }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const warpRef = useRef(warp);
  warpRef.current = warp;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      52,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.1,
      200
    );
    camera.position.z = 12.5;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    // Browser without graphics acceleration: draw the background smaller and at 30fps,
    // so the CPU stays free for the countdown and the sound
    const gl = renderer.getContext();
    const gpuInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const gpuName = gpuInfo ? String(gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)) : "";
    const noGpu = /swiftshader|basic render|llvmpipe|warp/i.test(gpuName);
    const minFrameMs = noGpu ? 30 : 12;
    renderer.setPixelRatio(noGpu ? 0.5 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Tilted 3D Silver Globe (wireframe meridians/parallels + Fibonacci node dots)
    const globeGroup = new THREE.Group();
    globeGroup.rotation.z = 0.2;
    globeGroup.rotation.x = 0.16;
    rootGroup.add(globeGroup);

    const sphereGeo = new THREE.SphereGeometry(4.15, 28, 18);
    const wireGeo = new THREE.WireframeGeometry(sphereGeo);
    sphereGeo.dispose();
    const wireMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.14,
    });
    const globeWire = new THREE.LineSegments(wireGeo, wireMat);
    globeGroup.add(globeWire);

    // Evenly distributed glowing silver dots across globe surface (Fibonacci sphere)
    const nodeCount = 560;
    const nodePos = new Float32Array(nodeCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const globeRadius = 4.22;
    for (let i = 0; i < nodeCount; i += 1) {
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      nodePos[i * 3] = Math.cos(theta) * r * globeRadius;
      nodePos[i * 3 + 1] = y * globeRadius;
      nodePos[i * 3 + 2] = Math.sin(theta) * r * globeRadius;
    }
    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute("position", new THREE.BufferAttribute(nodePos, 3));
    const nodeMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.075,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const globeNodes = new THREE.Points(nodeGeo, nodeMat);
    globeGroup.add(globeNodes);

    // Subtle soft inner core rim sphere to give true 3D globe depth
    const coreGeo = new THREE.SphereGeometry(3.98, 24, 24);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.42,
    });
    const globeCore = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(globeCore);

    // Dual delicate orbital silver rings framing the globe
    const ringGeoA = new THREE.TorusGeometry(5.1, 0.018, 12, 128);
    const ringMatA = new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.24,
    });
    const ringA = new THREE.Mesh(ringGeoA, ringMatA);
    ringA.rotation.x = Math.PI * 0.42;
    ringA.rotation.y = 0.22;
    rootGroup.add(ringA);

    const ringGeoB = new THREE.TorusGeometry(5.65, 0.012, 12, 128);
    const ringMatB = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.14,
    });
    const ringB = new THREE.Mesh(ringGeoB, ringMatB);
    ringB.rotation.x = -Math.PI * 0.36;
    ringB.rotation.z = -0.3;
    rootGroup.add(ringB);

    // Deep background starfield warp
    const starCount = 400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      starPos[i * 3] = (Math.random() - 0.5) * 32;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 20;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 0.085,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Gentle pointer parallax
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointer.ty = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    const onLeave = () => {
      pointer.tx = 0;
      pointer.ty = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let curWarp = 0.08;
    /** step = elapsed time in 60fps frames, so the speed is the same on every screen */
    const renderFrame = (step: number) => {
      curWarp += (warpRef.current - curWarp) * 0.05 * step;
      pointer.x += (pointer.tx - pointer.x) * 0.04 * step;
      pointer.y += (pointer.ty - pointer.y) * 0.04 * step;

      const t = performance.now() * 0.00045;
      globeGroup.rotation.y += (0.0022 + curWarp * 0.022) * step;
      globeGroup.rotation.x = 0.16 + Math.sin(t) * 0.06;

      ringA.rotation.z += (0.0018 + curWarp * 0.018) * step;
      ringB.rotation.z -= (0.0014 + curWarp * 0.014) * step;

      rootGroup.rotation.y = pointer.x * 0.12;
      rootGroup.rotation.x = pointer.y * 0.08;
      rootGroup.position.x = -pointer.x * 0.35;
      // Sits slightly low so the globe is centred behind the content, clear of the logo
      rootGroup.position.y = -0.85 + pointer.y * 0.25;

      const arr = starGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < starCount; i += 1) {
        arr[i * 3 + 2] += (0.045 + curWarp * 0.7) * step;
        if (arr[i * 3 + 2] > 14) arr[i * 3 + 2] = -26;
      }
      starGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };

    let lastFrame = 0;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const elapsed = now - lastFrame;
      if (elapsed < minFrameMs) return;
      lastFrame = now;
      renderFrame(Math.min(elapsed / 16.67, 4));
    };

    if (reduceMotion) {
      renderFrame(1);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      wireGeo.dispose();
      wireMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      ringGeoA.dispose();
      ringMatA.dispose();
      ringGeoB.dispose();
      ringMatB.dispose();
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 pointer-events-none z-0" />;
}
