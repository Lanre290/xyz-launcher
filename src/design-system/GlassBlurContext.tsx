import React, { ComponentRef, createContext, RefObject, useContext } from 'react';
import { View } from 'react-native';
import type { SkImage } from '@shopify/react-native-skia';

export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

export interface GlassEnvironmentValue {
  blurTarget?: BlurTargetRef;
  backdropMode: string;
  wallpaperImage: SkImage | null;
  /** Optional exact backdrop container dimensions (avoids Android status/nav bar height skew) */
  screenSize?: [number, number];
  /** Optional window origin of the backdrop container so child measureInWindow aligns 1:1 */
  rootOrigin?: [number, number];
  /** When true, wallpaperImage is rendered as Lock Screen uncropped feathered hero + blurred bleed */
  heroMode?: boolean;
  /** [heroX, heroY, heroW, heroH] in backdrop coordinates when heroMode is true */
  heroRect?: [number, number, number, number];
  /** Bumped whenever parent layout or entrance animation shifts glass child positions */
  layoutEpoch?: number;
}

const DEFAULT_ENV: GlassEnvironmentValue = {
  blurTarget: undefined,
  backdropMode: 'liquid-ocean',
  wallpaperImage: null,
};

const GlassEnvironmentContext = createContext<GlassEnvironmentValue>(DEFAULT_ENV);

export const GlassEnvironmentProvider = GlassEnvironmentContext.Provider;

export function useGlassEnvironment(): GlassEnvironmentValue {
  return useContext(GlassEnvironmentContext);
}
