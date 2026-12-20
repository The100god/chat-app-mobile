import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { ResizeMode, Video } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { showToast } from './Toast';

const { width, height } = Dimensions.get('window');

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

interface MediaViewerModalProps {
  visible: boolean;
  mediaUrls: string[];
  initialIndex?: number;
  onClose: () => void;
}

function isVideoUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  const clean = lower.split('#')[0].split('?')[0];
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.avi') ||
    clean.endsWith('.mkv') ||
    clean.endsWith('.m4v') ||
    lower.includes('/video/upload/') ||
    lower.startsWith('data:video')
  );
}

function getFileExtension(url: string): string {
  const clean = url.split('#')[0].split('?')[0].toLowerCase();
  const known = [
    '.mp4',
    '.webm',
    '.mov',
    '.mkv',
    '.avi',
    '.m4v',
    '.png',
    '.webp',
    '.gif',
    '.jpeg',
    '.jpg',
  ];
  for (const ext of known) {
    if (clean.endsWith(ext)) return ext;
  }
  return isVideoUrl(url) ? '.mp4' : '.jpg';
}

function getMimeType(ext: string): string {
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mkv':
      return 'video/x-matroska';
    case '.avi':
      return 'video/x-msvideo';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    default:
      return 'image/jpeg';
  }
}

export const MediaViewerModal: React.FC<MediaViewerModalProps> = ({
  visible,
  mediaUrls,
  initialIndex = 0,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isDownloading, setIsDownloading] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const resetZoom = useCallback(() => {
    scale.value = withTiming(1, { duration: 160 });
    savedScale.value = 1;
    translateX.value = withTiming(0, { duration: 160 });
    translateY.value = withTiming(0, { duration: 160 });
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    setZoomPercent(100);
  }, [scale, savedScale, translateX, translateY, savedTranslateX, savedTranslateY]);

  useEffect(() => {
    if (visible) {
      const safeIndex =
        mediaUrls.length > 0
          ? Math.min(Math.max(initialIndex, 0), mediaUrls.length - 1)
          : 0;
      setCurrentIndex(safeIndex);
      resetZoom();
    }
  }, [initialIndex, visible, mediaUrls.length, resetZoom]);

  const currentUrl = mediaUrls[currentIndex] || mediaUrls[0] || '';
  const isVideo = isVideoUrl(currentUrl);

  const applyButtonZoom = useCallback(
    (next: number) => {
      const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100));
      scale.value = withTiming(clamped, { duration: 160 });
      savedScale.value = clamped;
      if (clamped <= 1) {
        translateX.value = withTiming(0, { duration: 160 });
        translateY.value = withTiming(0, { duration: 160 });
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
      }
      setZoomPercent(Math.round(clamped * 100));
    },
    [scale, savedScale, translateX, translateY, savedTranslateX, savedTranslateY]
  );

  const handleZoomIn = () => {
    if (isVideo) return;
    applyButtonZoom(savedScale.value + ZOOM_STEP);
  };

  const handleZoomOut = () => {
    if (isVideo) return;
    applyButtonZoom(savedScale.value - ZOOM_STEP);
  };

  const handleNext = () => {
    if (currentIndex < mediaUrls.length - 1) {
      resetZoom();
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      resetZoom();
      setCurrentIndex(currentIndex - 1);
    }
  };

  const handleDownload = async () => {
    if (!currentUrl || isDownloading) return;
    setIsDownloading(true);

    try {
      const ext = getFileExtension(currentUrl);
      const mimeType = getMimeType(ext);
      const timeStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `Chugli-${isVideo ? 'video' : 'image'}-${timeStamp}${ext}`;
      const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!baseDir) {
        throw new Error('Storage directory is unavailable');
      }
      const tempUri = `${baseDir}${fileName}`;

      const downloadResult = await FileSystem.downloadAsync(currentUrl, tempUri);
      if (downloadResult.status < 200 || downloadResult.status >= 300) {
        throw new Error(`Download failed (${downloadResult.status})`);
      }

      if (Platform.OS === 'android') {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          showToast('Save cancelled — no folder selected', 'info');
          await FileSystem.deleteAsync(downloadResult.uri, { idempotent: true });
          return;
        }
        const base64 = await FileSystem.readAsStringAsync(downloadResult.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permissions.directoryUri,
          fileName,
          mimeType
        );
        await FileSystem.writeAsStringAsync(destUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await FileSystem.deleteAsync(downloadResult.uri, { idempotent: true });
        showToast(`${isVideo ? 'Video' : 'Image'} saved!`, 'success');
      } else {
        await Share.share({
          url: downloadResult.uri,
          message: fileName,
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not download media', 'error');
    } finally {
      setIsDownloading(false);
    }
  };

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, savedScale.value * e.scale));
      scale.value = next;
    })
    .onEnd(() => {
      const finalScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale.value));
      savedScale.value = finalScale;
      if (finalScale <= 1) {
        translateX.value = withTiming(0, { duration: 150 });
        translateY.value = withTiming(0, { duration: 150 });
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
      }
      runOnJS(setZoomPercent)(Math.round(finalScale * 100));
    });

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value <= 1) return;
      const maxX = ((scale.value - 1) * width) / 2;
      const maxY = ((scale.value - 1) * height * 0.72) / 2;
      translateX.value = Math.max(-maxX, Math.min(maxX, savedTranslateX.value + e.translationX));
      translateY.value = Math.max(-maxY, Math.min(maxY, savedTranslateY.value + e.translationY));
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1) {
        scale.value = withTiming(1, { duration: 180 });
        savedScale.value = 1;
        translateX.value = withTiming(0, { duration: 180 });
        translateY.value = withTiming(0, { duration: 180 });
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
        runOnJS(setZoomPercent)(100);
      } else {
        scale.value = withTiming(2, { duration: 180 });
        savedScale.value = 2;
        runOnJS(setZoomPercent)(200);
      }
    });

  const composedGesture = Gesture.Simultaneous(
    doubleTapGesture,
    Gesture.Simultaneous(pinchGesture, panGesture)
  );

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  if (!visible || !currentUrl) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      hardwareAccelerated
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.overlay}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.counterPill}>
            <Text style={styles.counterText}>
              {currentIndex + 1} / {mediaUrls.length}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={22} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {/* Media Content */}
        <View style={styles.mediaContainer}>
          {isVideo ? (
            <Video
              key={currentUrl}
              source={{ uri: currentUrl }}
              style={styles.fullMedia}
              resizeMode={ResizeMode.CONTAIN}
              useNativeControls
              shouldPlay={false}
            />
          ) : (
            <GestureDetector gesture={composedGesture}>
              <Animated.Image
                key={currentUrl}
                source={{ uri: currentUrl }}
                style={[styles.fullMedia, animatedImageStyle]}
                resizeMode="contain"
              />
            </GestureDetector>
          )}
        </View>

        {/* Previous / Next Navigation */}
        {mediaUrls.length > 1 ? (
          <>
            {currentIndex > 0 && (
              <TouchableOpacity style={styles.prevBtn} onPress={handlePrev}>
                <ChevronLeft size={30} color="#ffffff" />
              </TouchableOpacity>
            )}

            {currentIndex < mediaUrls.length - 1 && (
              <TouchableOpacity style={styles.nextBtn} onPress={handleNext}>
                <ChevronRight size={30} color="#ffffff" />
              </TouchableOpacity>
            )}
          </>
        ) : null}

        {/* Bottom Controls Bar */}
        <View style={styles.bottomBar}>
          {!isVideo && (
            <View style={styles.zoomGroup}>
              <TouchableOpacity
                style={[styles.iconBtn, zoomPercent <= 100 && styles.disabledBtn]}
                onPress={handleZoomOut}
                disabled={zoomPercent <= 100}
              >
                <ZoomOut size={18} color="#ffffff" />
              </TouchableOpacity>
              <Text style={styles.zoomText}>{zoomPercent}%</Text>
              <TouchableOpacity
                style={[styles.iconBtn, zoomPercent >= 400 && styles.disabledBtn]}
                onPress={handleZoomIn}
                disabled={zoomPercent >= 400}
              >
                <ZoomIn size={18} color="#ffffff" />
              </TouchableOpacity>
              {zoomPercent > 100 && (
                <TouchableOpacity style={styles.iconBtn} onPress={resetZoom}>
                  <RotateCcw size={16} color="#ffffff" />
                </TouchableOpacity>
              )}
            </View>
          )}

          <TouchableOpacity
            style={[styles.downloadBtn, isDownloading && styles.disabledBtn]}
            onPress={handleDownload}
            disabled={isDownloading}
            activeOpacity={0.8}
          >
            {isDownloading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Download size={16} color="#ffffff" />
            )}
            <Text style={styles.downloadBtnText}>
              {isDownloading ? 'Saving...' : `Download ${isVideo ? 'Video' : 'Image'}`}
            </Text>
          </TouchableOpacity>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBar: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 36,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  counterPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  counterText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 20,
  },
  mediaContainer: {
    width,
    height: height * 0.72,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  fullMedia: {
    width: '100%',
    height: '100%',
  },
  prevBtn: {
    position: 'absolute',
    left: 10,
    top: '50%',
    marginTop: -24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 24,
    padding: 8,
    zIndex: 15,
  },
  nextBtn: {
    position: 'absolute',
    right: 10,
    top: '50%',
    marginTop: -24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 24,
    padding: 8,
    zIndex: 15,
  },
  bottomBar: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 40 : 28,
    left: 16,
    right: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    zIndex: 20,
  },
  zoomGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 24, 27, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 16,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  iconBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  zoomText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    minWidth: 40,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  downloadBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
});
