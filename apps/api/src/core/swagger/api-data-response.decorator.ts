import { applyDecorators, HttpStatus, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';

/** Documents a response inside the `{ data }` envelope. */
export function ApiDataResponse(
  model: Type<unknown>,
  status: HttpStatus = HttpStatus.OK,
  { isArray = false } = {},
) {
  const item = { $ref: getSchemaPath(model) };
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      schema: {
        type: 'object',
        required: ['data'],
        properties: { data: isArray ? { type: 'array', items: item } : item },
      },
    }),
  );
}
