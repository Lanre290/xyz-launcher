import React, { ComponentRef, createContext, RefObject, useContext } from 'react';
import { View } from 'react-native';
import type { SkImage } from '@shopify/react-native-skia';

export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

export interface GlassEnvironmentValue {
  blurTarget?: BlurTargetRef;
  backdropMode: string;
  wallpaperImage: SkImage | null;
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
