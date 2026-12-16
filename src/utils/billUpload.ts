const MAX_INLINE_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2400;

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Could not compress this bill image.'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

export async function prepareBillFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= MAX_INLINE_IMAGE_BYTES) {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const originalMaxDimension = Math.max(bitmap.width, bitmap.height);
    const baseScale = Math.min(1, MAX_IMAGE_DIMENSION / originalMaxDimension);
    const qualities = [0.86, 0.76, 0.86, 0.76, 0.86, 0.76];
    const scaleFactors = [1, 1, 0.82, 0.82, 0.67, 0.67];

    for (let attempt = 0; attempt < qualities.length; attempt++) {
      const scale = baseScale * scaleFactors[attempt];
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Could not prepare this bill image for upload.');
      }

      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const compressed = await canvasToJpegBlob(canvas, qualities[attempt]);
      if (compressed.size <= MAX_INLINE_IMAGE_BYTES) {
        const outputName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([compressed], outputName, {
          type: 'image/jpeg',
          lastModified: file.lastModified,
        });
      }
    }

    throw new Error(
      'This image is too large to upload after compression. Crop it to the bill page and try again.'
    );
  } finally {
    bitmap.close();
  }
}
