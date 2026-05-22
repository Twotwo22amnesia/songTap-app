import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'

const webStorage = typeof window !== 'undefined' ? window.localStorage : null

export const storage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return webStorage?.getItem(key) ?? null
    }
    return SecureStore.getItemAsync(key)
  },

  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webStorage?.setItem(key, value)
      return
    }
    await SecureStore.setItemAsync(key, value)
  },

  deleteItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      webStorage?.removeItem(key)
      return
    }
    await SecureStore.deleteItemAsync(key)
  },
}