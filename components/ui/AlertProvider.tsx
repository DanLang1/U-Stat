import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import React, { createContext, useContext, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/ThemedText';
import { AlertOverlay } from '@/components/ui/AlertOverlay';
import { useTheme } from '@/context/ThemeContext';
import { getSizeClassValue, scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface AlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface AlertOptions {
  title: string;
  message?: string;
  buttons?: AlertButton[];
}

interface AlertContextType {
  showAlert: (options: AlertOptions) => void;
}

const AlertContext = createContext<AlertContextType | null>(null);

export function useAlert() {
  const context = useContext(AlertContext);
  if (!context) {
    throw new Error('useAlert must be used within an AlertProvider');
  }
  return context;
}

export function AlertProvider({ children }: { children: React.ReactNode }) {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const [options, setOptions] = useState<AlertOptions | null>(null);
  const { palette } = useTheme();

  const showAlert = (alertOptions: AlertOptions) => {
    Keyboard.dismiss();
    setOptions(alertOptions);
  };

  const handleDismiss = () => {
    setOptions(null);
  };

  const handleButtonPress = (button: AlertButton) => {
    handleDismiss();
    button.onPress?.();
  };

  const buttons: AlertButton[] = options?.buttons ?? [{ text: 'OK' }];

  return (
    <AlertContext.Provider value={{ showAlert }}>
      {children}
      {options && (
        <AlertOverlay onRequestClose={handleDismiss}>
          <Animated.View
            entering={FadeIn.duration(200)}
            style={[styles.overlay, { backgroundColor: palette.overlayDark70 }]}>
            <View
              style={[
                styles.container,
                { backgroundColor: palette.elevatedBg, borderColor: palette.overlay20 },
              ]}>
              <Pressable
                style={[styles.closeButton, { backgroundColor: palette.overlay10 }]}
                onPress={handleDismiss}
                hitSlop={8}>
                <MaterialCommunityIcons
                  name="close"
                  size={scaleBySizeClass(18, sizeClass)}
                  color={palette.textMuted}
                />
              </Pressable>

              <ThemedText style={styles.title}>{options.title}</ThemedText>
              {options.message && (
                <ThemedText style={[styles.message, { color: palette.textMuted }]}>
                  {options.message}
                </ThemedText>
              )}
              <View style={styles.buttonContainer}>
                {buttons.map((button) => {
                  const isCancel = button.style === 'cancel';
                  return (
                    <Pressable
                      key={button.text}
                      style={({ pressed }) => [
                        styles.button,
                        { backgroundColor: palette.accent },
                        isCancel && [
                          styles.cancelButton,
                          { backgroundColor: palette.overlay10, borderColor: palette.overlay20 },
                        ],
                        button.style === 'destructive' && { backgroundColor: palette.danger },
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => handleButtonPress(button)}>
                      <ThemedText
                        style={[
                          styles.buttonText,
                          { color: isCancel ? palette.text : palette.textOnAccent },
                        ]}>
                        {button.text}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </Animated.View>
        </AlertOverlay>
      )}
    </AlertContext.Provider>
  );
}

function createStyles(sizeClass: SizeClass) {
  const modalMaxWidth = getSizeClassValue({ small: 340, medium: 420, large: 520 }, sizeClass);

  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 32,
    },
    container: {
      borderRadius: 16,
      padding: 24,
      width: '100%',
      maxWidth: modalMaxWidth,
      borderWidth: 1,
      position: 'relative',
    },
    closeButton: {
      position: 'absolute',
      top: 12,
      right: 12,
      padding: 4,
      borderRadius: 12,
    },
    title: {
      fontSize: scaleBySizeClass(18, sizeClass),
      fontFamily: Fonts.bold,
      textAlign: 'center',
      marginBottom: 12,
    },
    message: {
      fontSize: scaleBySizeClass(14, sizeClass),
      textAlign: 'center',
      marginBottom: 22,
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
    buttonContainer: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 2,
    },
    button: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelButton: {
      borderWidth: 1,
    },
    buttonPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
    buttonText: {
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
