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

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, el.clientWidth / Math.max(1, el.clientHeight), 0.1, 200);
    camera.position.z = 12;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);

    const ringGeo = new THREE.TorusGeometry(4.8, 0.025, 16, 120);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.22 });
    const outerRing = new THREE.Mesh(ringGeo, ringMat);
    scene.add(outerRing);

    const starCount = 420;
    const pos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 32;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 20;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.09, transparent: true, opacity: 0.72 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let curWarp = 0.08;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      curWarp += (warpRef.current - curWarp) * 0.05;
      outerRing.rotation.z += 0.004 + curWarp * 0.03;
      outerRing.rotation.x = Math.sin(Date.now() * 0.0005) * 0.35;

      const arr = starGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < starCount; i++) {
        arr[i * 3 + 2] += 0.05 + curWarp * 0.7;
        if (arr[i * 3 + 2] > 14) arr[i * 3 + 2] = -26;
      }
      starGeo.attributes.position.needsUpdate = true;
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0 pointer-events-none z-0" />;
}
