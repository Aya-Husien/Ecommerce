import { HttpStatus, ParseFilePipe, FileTypeValidator } from '@nestjs/common';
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

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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
