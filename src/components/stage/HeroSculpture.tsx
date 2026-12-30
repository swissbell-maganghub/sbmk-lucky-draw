"use client";
import React, { useEffect, useRef } from "react";
import * as THREE from "three";

export function HeroSculpture() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = containerRef.current;
    if (!wrap) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      48,
      wrap.clientWidth / Math.max(1, wrap.clientHeight),
      0.1,
      100
    );
    camera.position.z = 10;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    const dpr = Math.min(window.devicePixelRatio, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    wrap.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    // Layer 1: Full-hero silver & ice-white twinkling micro-stars with gentle upward drift
    const dotCount = 360;
    const dotPos = new Float32Array(dotCount * 3);
    const dotScale = new Float32Array(dotCount);
    const dotPhase = new Float32Array(dotCount);
    const dotSpeed = new Float32Array(dotCount);
    const dotDrift = new Float32Array(dotCount);
    const dotColor = new Float32Array(dotCount * 3);

    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xe2e8f0),
      new THREE.Color(0xcbd5e1),
      new THREE.Color(0xbae6fd),
    ];

    for (let i = 0; i < dotCount; i++) {
      dotPos[i * 3] = (Math.random() - 0.5) * 28.0;
      dotPos[i * 3 + 1] = (Math.random() - 0.5) * 14.0;
      dotPos[i * 3 + 2] = (Math.random() - 0.5) * 6.5;
      dotScale[i] = 2.4 + Math.random() * 4.6;
      dotPhase[i] = Math.random() * Math.PI * 2;
      dotSpeed[i] = 1.5 + Math.random() * 3.8;
      dotDrift[i] = 0.08 + Math.random() * 0.22;
      const c = palette[i % palette.length];
      dotColor[i * 3] = c.r;
      dotColor[i * 3 + 1] = c.g;
      dotColor[i * 3 + 2] = c.b;
    }

    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute("position", new THREE.BufferAttribute(dotPos, 3));
    dotGeo.setAttribute("aScale", new THREE.BufferAttribute(dotScale, 1));
    dotGeo.setAttribute("aPhase", new THREE.BufferAttribute(dotPhase, 1));
    dotGeo.setAttribute("aSpeed", new THREE.BufferAttribute(dotSpeed, 1));
    dotGeo.setAttribute("aDrift", new THREE.BufferAttribute(dotDrift, 1));
    dotGeo.setAttribute("aColor", new THREE.BufferAttribute(dotColor, 3));

    const dotMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      vertexShader: `
        attribute float aScale;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aDrift;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aDrift + 7.0, 14.0) - 7.0;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float pulse = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
          float twinkle = pow(pulse, 2.1);
          vAlpha = 0.14 + 0.86 * twinkle;
          vColor = aColor;
          gl_PointSize = aScale * (0.65 + 0.55 * twinkle) * uPixelRatio * (10.0 / max(2.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor, pow(glow, 1.6) * vAlpha);
        }
      `,
    });

    const dots = new THREE.Points(dotGeo, dotMat);
    group.add(dots);

    // Layer 2: Delicate 4-point silver diamond sparkles across full hero
    const glintCount = 46;
    const glintPos = new Float32Array(glintCount * 3);
    const glintScale = new Float32Array(glintCount);
    const glintPhase = new Float32Array(glintCount);
    const glintSpeed = new Float32Array(glintCount);
    const glintDrift = new Float32Array(glintCount);

    for (let i = 0; i < glintCount; i++) {
      glintPos[i * 3] = (Math.random() - 0.5) * 26.0;
      glintPos[i * 3 + 1] = (Math.random() - 0.5) * 13.0;
      glintPos[i * 3 + 2] = (Math.random() - 0.5) * 5.0;
      glintScale[i] = 9.0 + Math.random() * 10.0;
      glintPhase[i] = Math.random() * Math.PI * 2;
      glintSpeed[i] = 1.3 + Math.random() * 2.8;
      glintDrift[i] = 0.05 + Math.random() * 0.14;
    }

    const glintGeo = new THREE.BufferGeometry();
    glintGeo.setAttribute("position", new THREE.BufferAttribute(glintPos, 3));
    glintGeo.setAttribute("aScale", new THREE.BufferAttribute(glintScale, 1));
    glintGeo.setAttribute("aPhase", new THREE.BufferAttribute(glintPhase, 1));
    glintGeo.setAttribute("aSpeed", new THREE.BufferAttribute(glintSpeed, 1));
    glintGeo.setAttribute("aDrift", new THREE.BufferAttribute(glintDrift, 1));

    const glintMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      vertexShader: `
        attribute float aScale;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aDrift;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aDrift + 6.5, 13.0) - 6.5;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float pulse = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
          float twinkle = pow(pulse, 2.8);
          vAlpha = 0.08 + 0.92 * twinkle;
          gl_PointSize = aScale * (0.55 + 0.65 * twinkle) * uPixelRatio * (10.0 / max(2.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 p = abs(gl_PointCoord - vec2(0.5)) * 2.0;
          float hRay = exp(-p.y * 10.0) * smoothstep(1.0, 0.0, p.x);
          float vRay = exp(-p.x * 10.0) * smoothstep(1.0, 0.0, p.y);
          float core = smoothstep(0.3, 0.0, length(p));
          float star = clamp(hRay + vRay + core * 0.9, 0.0, 1.0);
          if (star < 0.02) discard;
          gl_FragColor = vec4(0.95, 0.97, 1.0, star * vAlpha);
        }
      `,
    });

    const glints = new THREE.Points(glintGeo, glintMat);
    group.add(glints);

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
      if (!wrap) return;
      camera.aspect = wrap.clientWidth / Math.max(1, wrap.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let isVisible = true;
    const startTime = performance.now();

    const renderFrame = () => {
      const elapsed = (performance.now() - startTime) * 0.001;
      dotMat.uniforms.uTime.value = elapsed;
      glintMat.uniforms.uTime.value = elapsed;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      group.rotation.y = pointer.x * 0.14 + Math.sin(elapsed * 0.15) * 0.04;
      group.rotation.x = pointer.y * 0.1 + Math.cos(elapsed * 0.12) * 0.03;
      group.position.x = -pointer.x * 0.35;
      group.position.y = pointer.y * 0.25;
      renderer.render(scene, camera);
    };

    const animate = () => {
      if (!isVisible || reduceMotion) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      renderFrame();
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        const nextVisible = Boolean(entry?.isIntersecting);
        if (nextVisible && !isVisible) {
          isVisible = true;
          if (!rafId && !reduceMotion) animate();
        } else if (!nextVisible) {
          isVisible = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }
      },
      { threshold: 0.02 }
    );
    observer.observe(wrap);

    if (reduceMotion) {
      renderFrame();
    } else {
      animate();
    }

    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      dotGeo.dispose();
      dotMat.dispose();
      glintGeo.dispose();
      glintMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === wrap) {
        wrap.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="w-full h-full pointer-events-none" />;
}
