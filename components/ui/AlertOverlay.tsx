import { ReactNode } from 'react';
import { Modal, Platform } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

interface AlertOverlayProps {
  children: ReactNode;
  onRequestClose: () => void;
}

export function AlertOverlay({ children, onRequestClose }: AlertOverlayProps) {
  if (Platform.OS === 'ios') return <FullWindowOverlay>{children}</FullWindowOverlay>;

  return (
    <Modal
      transparent
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onRequestClose}>
      {children}
    </Modal>
  );
}
