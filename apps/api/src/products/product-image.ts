import { HttpStatus, ParseFilePipe, FileTypeValidator } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AppException } from '@app/common';

export interface ProductImage {
  buffer: Buffer;
  mimetype: string;
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ProductImageInterceptor = FileInterceptor('image', {
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

export const productImagePipe = new ParseFilePipe({
  fileIsRequired: false,
  validators: [
    new FileTypeValidator({
      fileType: new RegExp(`^(${Object.keys(EXTENSIONS).join('|')})$`),
      overrideMimeType: true,
    }),
  ],
  exceptionFactory: () =>
    new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_IMAGE',
      'The image must be a JPEG, PNG or WebP file',
    ),
});

export function extensionOf(image: ProductImage): string {
  return EXTENSIONS[image.mimetype];
}
