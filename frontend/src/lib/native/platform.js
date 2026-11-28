import { Capacitor } from '@capacitor/core';

/** True inside the Capacitor Android/iOS shell, false in a regular browser. */
export const isNative = () => Capacitor.isNativePlatform();
/** 'android' | 'ios' | 'web' */
export const platform = () => Capacitor.getPlatform();
/** Whether a given native plugin is available on this platform. */
export const hasPlugin = (name) => Capacitor.isPluginAvailable(name);
