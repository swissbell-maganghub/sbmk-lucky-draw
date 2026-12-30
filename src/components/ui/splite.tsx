"use client";
import React from "react";

interface SplineSceneProps {
  scene: string;
  className?: string;
}

export function SplineScene({ scene, className }: SplineSceneProps) {
  return (
    <div
      className={className}
      data-spline-scene={scene}
      aria-label="Spline 3D Scene Container"
    />
  );
}
