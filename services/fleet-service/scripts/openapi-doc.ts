import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { format } from 'prettier';
import { stringify } from 'yaml';
import { z } from 'zod';
import {
  FUEL_TYPES,
  MAINTENANCE_TYPES,
  TRANSMISSIONS,
  VEHICLE_STATUSES,
  createCategorySchema,
  createLocationSchema,
  createMaintenanceSchema,
  createOperatorSchema,
  createVehicleSchema,
  moneySchema,
  openingHoursSchema,
  pageQuerySchema,
  updateCategorySchema,
  updateLocationSchema,
  updateOperatorSchema,
  updatePhotoSchema,
  updateVehicleSchema,
  vehicleListQuerySchema,
  vehicleStatusSchema,
} from '../src/schemas';

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();
const bearer = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});
const problems = registry.register(
  'Problem',
  z.object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    code: z.string(),
    detail: z.string().optional(),
    correlationId: z.string(),
    errors: z.array(
      z.object({ field: z.string(), code: z.string(), message: z.string() }),
    ),
  }),
);

// ---------------------------------------------------------------- responses

const operatorOut = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED']),
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  turnaroundBufferMinutes: z.int(),
  version: z.int(),
  createdAt: z.string(),
});
const locationOut = z.object({
  id: z.uuid(),
  operatorId: z.uuid(),
  name: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string(),
  openingHours: openingHoursSchema,
  contactPhone: z.string().nullable(),
  active: z.boolean(),
  version: z.int(),
});
const photoOut = z.object({
  id: z.uuid(),
  key: z.string(),
  position: z.int(),
  isCover: z.boolean(),
  url: z.string(),
  thumbnailUrl: z.string(),
});
const vehicleOut = z.object({
  id: z.uuid(),
  operatorId: z.uuid(),
  locationId: z.uuid(),
  categoryId: z.uuid(),
  registrationNumber: z.string(),
  make: z.string(),
  model: z.string(),
  year: z.int(),
  transmission: z.enum(TRANSMISSIONS).nullable(),
  fuelType: z.enum(FUEL_TYPES).nullable(),
  seats: z.int().nullable(),
  doors: z.int().nullable(),
  luggage: z.int().nullable(),
  description: z.string().nullable(),
  dailyRate: moneySchema,
  status: z.enum(VEHICLE_STATUSES),
  listed: z.boolean(),
  retiredAt: z.string().nullable(),
  version: z.int(),
  createdAt: z.string(),
  photos: z.array(photoOut),
});
const maintenanceOut = z.object({
  id: z.uuid(),
  vehicleId: z.uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  type: z.enum(MAINTENANCE_TYPES),
  note: z.string().nullable(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']),
  createdAt: z.string(),
});
const categoryOut = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  displayOrder: z.int(),
});
const catalogLocationOut = z.object({
  id: z.uuid(),
  operatorId: z.uuid(),
  operatorName: z.string(),
  name: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string(),
  openingHours: openingHoursSchema,
});
const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

// ---------------------------------------------------------------- registration

const json = <T extends z.ZodType>(schema: T) => ({
  content: { 'application/json': { schema } },
});
const secured = [{ [bearer.name]: [] }];
const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problems } },
});
const ID = z.uuid();
const etag = {
  ETag: {
    description:
      'Version of the record, `"v<version>"`; send it back as If-Match',
    schema: { type: 'string' as const },
  },
};
const ifMatch = z
  .string()
  .optional()
  .openapi({
    param: { name: 'If-Match', in: 'header' },
    description: 'Optional: `"v<version>"`; 412 when the record changed',
  });

interface Endpoint {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  summary: string;
  /** Required permission; omitted for public routes. */
  permission?: string;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  ok: [
    status: number,
    description: string,
    schema?: z.ZodType,
    versioned?: boolean,
  ];
  errors?: Record<number, string>;
  multipart?: boolean;
}

function endpoint(e: Endpoint): void {
  const [status, description, schema, versioned] = e.ok;
  const patching = e.method === 'patch' && e.body !== undefined;
  registry.registerPath({
    method: e.method,
    path: e.path,
    summary: e.permission ? `${e.summary} (${e.permission})` : e.summary,
    ...(e.permission && { security: secured }),
    request: {
      ...(e.params && { params: e.params }),
      ...(e.query && { query: e.query }),
      ...(patching && { headers: z.object({ 'If-Match': ifMatch }) }),
      ...(e.body && { body: { required: true, ...json(e.body) } }),
      ...(e.multipart && {
        body: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: z.object({
                file: z.string().openapi({
                  format: 'binary',
                  description: 'JPEG, PNG or WebP, at most 5 MB',
                }),
              }),
            },
          },
        },
      }),
    },
    responses: {
      [status]: {
        description,
        ...(versioned && { headers: etag }),
        ...(schema && json(schema)),
      },
      ...(e.permission && {
        401: problem('UNAUTHENTICATED'),
        403: problem('FORBIDDEN'),
      }),
      ...Object.fromEntries(
        Object.entries(e.errors ?? {}).map(([code, text]) => [
          code,
          problem(text),
        ]),
      ),
      ...(patching && { 412: problem('PRECONDITION_FAILED') }),
    },
  });
}

const id = z.object({ id: ID });
const vehicleId = (extra: z.ZodRawShape) => z.object({ id: ID, ...extra });
const notFound = { 404: 'NOT_FOUND (also another operator’s resource)' };
const invalid = { 422: 'VALIDATION_FAILED' };
const staffNote = 'staff only see their assigned locations';
const vehicleBase = '/v1/fleet/vehicles/{id}';

// Catalog (public)
endpoint({
  method: 'get',
  path: '/v1/catalog/categories',
  summary: 'Vehicle categories',
  ok: [200, 'Categories in display order', page(categoryOut)],
});
endpoint({
  method: 'get',
  path: '/v1/catalog/locations',
  summary: 'Active locations of active operators',
  query: pageQuerySchema,
  ok: [200, 'Locations', page(catalogLocationOut)],
  errors: invalid,
});
endpoint({
  method: 'get',
  path: '/v1/catalog/photos/{key}',
  summary: 'A vehicle photo (WebP); cached for a year, keys never change',
  params: z.object({
    key: z.string().openapi({
      description: '`<vehicleId>/<uuid>-1600.webp` or `-400.webp`',
    }),
  }),
  ok: [200, 'image/webp'],
  errors: { 404: 'NOT_FOUND' },
});

// Operator
endpoint({
  method: 'get',
  path: '/v1/fleet/operator',
  summary: 'Own operator profile',
  permission: 'fleet:read',
  ok: [200, 'Profile', operatorOut, true],
  errors: notFound,
});
endpoint({
  method: 'patch',
  path: '/v1/fleet/operator',
  summary: 'Edit profile and turnaround buffer (0 to 1440 minutes, RULE-09)',
  permission: 'fleet:manage',
  body: updateOperatorSchema,
  ok: [200, 'Updated', operatorOut, true],
  errors: { ...notFound, ...invalid },
});

// Locations
const locationId = z.object({ id: ID });
endpoint({
  method: 'get',
  path: '/v1/fleet/locations',
  summary: `List locations (${staffNote})`,
  permission: 'fleet:read',
  query: pageQuerySchema,
  ok: [200, 'Locations', page(locationOut)],
  errors: invalid,
});
endpoint({
  method: 'post',
  path: '/v1/fleet/locations',
  summary: 'Create a location',
  permission: 'fleet:manage',
  body: createLocationSchema,
  ok: [201, 'Created', locationOut, true],
  errors: invalid,
});
endpoint({
  method: 'get',
  path: '/v1/fleet/locations/{id}',
  summary: 'One location',
  permission: 'fleet:read',
  params: locationId,
  ok: [200, 'Location', locationOut, true],
  errors: notFound,
});
endpoint({
  method: 'patch',
  path: '/v1/fleet/locations/{id}',
  summary: 'Edit or deactivate a location',
  permission: 'fleet:manage',
  params: locationId,
  body: updateLocationSchema,
  ok: [200, 'Updated', locationOut, true],
  errors: { ...notFound, ...invalid },
});

// Vehicles
endpoint({
  method: 'get',
  path: '/v1/fleet/vehicles',
  summary: `List vehicles with filters (${staffNote})`,
  permission: 'fleet:read',
  query: vehicleListQuerySchema,
  ok: [200, 'Vehicles, newest first', page(vehicleOut)],
  errors: invalid,
});
endpoint({
  method: 'post',
  path: '/v1/fleet/vehicles',
  summary: 'Create an unlisted vehicle',
  permission: 'fleet:manage',
  body: createVehicleSchema,
  ok: [201, 'Created', vehicleOut, true],
  errors: { 409: 'REGISTRATION_TAKEN', ...invalid },
});
endpoint({
  method: 'get',
  path: vehicleBase,
  summary: 'One vehicle with photos',
  permission: 'fleet:read',
  params: id,
  ok: [200, 'Vehicle', vehicleOut, true],
  errors: notFound,
});
endpoint({
  method: 'patch',
  path: vehicleBase,
  summary: 'Edit a vehicle',
  permission: 'fleet:manage',
  params: id,
  body: updateVehicleSchema,
  ok: [200, 'Updated', vehicleOut, true],
  errors: {
    ...notFound,
    409: 'REGISTRATION_TAKEN',
    422: 'VALIDATION_FAILED or LISTING_INCOMPLETE',
  },
});
endpoint({
  method: 'post',
  path: `${vehicleBase}/listing`,
  summary: 'List the vehicle (RULE-31)',
  permission: 'fleet:manage',
  params: id,
  ok: [200, 'Listed', vehicleOut, true],
  errors: {
    ...notFound,
    409: 'VEHICLE_RETIRED',
    422: 'LISTING_INCOMPLETE (`errors` names the missing fields, including coverPhoto)',
  },
});
endpoint({
  method: 'delete',
  path: `${vehicleBase}/listing`,
  summary: 'Unlist the vehicle',
  permission: 'fleet:manage',
  params: id,
  ok: [200, 'Unlisted', vehicleOut, true],
  errors: notFound,
});
endpoint({
  method: 'put',
  path: `${vehicleBase}/status`,
  summary: 'Set ACTIVE, IN_MAINTENANCE or RETIRED (final, unlists, RULE-32)',
  permission: 'fleet:manage',
  params: id,
  body: vehicleStatusSchema,
  ok: [200, 'Updated', vehicleOut, true],
  errors: { ...notFound, 409: 'VEHICLE_RETIRED', ...invalid },
});

// Photos
endpoint({
  method: 'post',
  path: `${vehicleBase}/photos`,
  summary:
    'Upload a photo (multipart field `file`; at most 5 MB, 10 per vehicle)',
  permission: 'fleet:manage',
  params: id,
  multipart: true,
  ok: [201, 'Stored', photoOut],
  errors: {
    ...notFound,
    409: 'PHOTO_LIMIT',
    413: 'PAYLOAD_TOO_LARGE',
    422: 'INVALID_IMAGE or VALIDATION_FAILED',
  },
});
endpoint({
  method: 'patch',
  path: `${vehicleBase}/photos/{photoId}`,
  summary: 'Make the cover or move to a position (others shift)',
  permission: 'fleet:manage',
  params: vehicleId({ photoId: ID }),
  body: updatePhotoSchema,
  ok: [200, 'Updated', photoOut],
  errors: { ...notFound, ...invalid },
});
endpoint({
  method: 'delete',
  path: `${vehicleBase}/photos/{photoId}`,
  summary: 'Delete a photo (deleting the cover unlists the vehicle)',
  permission: 'fleet:manage',
  params: vehicleId({ photoId: ID }),
  ok: [204, 'Deleted'],
  errors: notFound,
});

// Maintenance
endpoint({
  method: 'get',
  path: `${vehicleBase}/maintenance`,
  summary: 'Maintenance history',
  permission: 'fleet:read',
  params: id,
  query: pageQuerySchema,
  ok: [200, 'Windows, newest first', page(maintenanceOut)],
  errors: { ...notFound, ...invalid },
});
endpoint({
  method: 'post',
  path: `${vehicleBase}/maintenance`,
  summary: 'Schedule a window',
  permission: 'fleet:manage',
  params: id,
  body: createMaintenanceSchema,
  ok: [201, 'Scheduled', maintenanceOut],
  errors: {
    ...notFound,
    409: 'MAINTENANCE_OVERLAP or INVALID_STATE (retired)',
    ...invalid,
  },
});
endpoint({
  method: 'post',
  path: `${vehicleBase}/maintenance/{mid}/complete`,
  summary: 'Complete a window that has started',
  permission: 'fleet:manage',
  params: vehicleId({ mid: ID }),
  ok: [200, 'Completed', maintenanceOut],
  errors: { ...notFound, 409: 'INVALID_STATE' },
});
endpoint({
  method: 'post',
  path: `${vehicleBase}/maintenance/{mid}/cancel`,
  summary: 'Cancel a scheduled window',
  permission: 'fleet:manage',
  params: vehicleId({ mid: ID }),
  ok: [200, 'Cancelled', maintenanceOut],
  errors: { ...notFound, 409: 'INVALID_STATE' },
});

// Platform admin
endpoint({
  method: 'get',
  path: '/v1/admin/categories',
  summary: 'All categories',
  permission: 'categories:manage',
  ok: [200, 'Categories', page(categoryOut)],
});
endpoint({
  method: 'post',
  path: '/v1/admin/categories',
  summary: 'Create a category',
  permission: 'categories:manage',
  body: createCategorySchema,
  ok: [201, 'Created', categoryOut],
  errors: { 409: 'CATEGORY_NAME_TAKEN', ...invalid },
});
endpoint({
  method: 'patch',
  path: '/v1/admin/categories/{id}',
  summary: 'Edit a category',
  permission: 'categories:manage',
  params: id,
  body: updateCategorySchema,
  ok: [200, 'Updated', categoryOut],
  errors: { 404: 'NOT_FOUND', 409: 'CATEGORY_NAME_TAKEN', ...invalid },
});
endpoint({
  method: 'delete',
  path: '/v1/admin/categories/{id}',
  summary: 'Delete an unused category',
  permission: 'categories:manage',
  params: id,
  ok: [204, 'Deleted'],
  errors: { 404: 'NOT_FOUND', 409: 'CATEGORY_IN_USE' },
});
endpoint({
  method: 'get',
  path: '/v1/admin/operators',
  summary: 'List operators',
  permission: 'operators:read',
  query: pageQuerySchema,
  ok: [200, 'Operators, newest first', page(operatorOut)],
  errors: invalid,
});
endpoint({
  method: 'post',
  path: '/v1/admin/operators',
  summary:
    'Create an operator (status INVITED until its first admin uses the fleet API)',
  permission: 'operators:manage',
  body: createOperatorSchema,
  ok: [201, 'Created', operatorOut, true],
  errors: invalid,
});
endpoint({
  method: 'get',
  path: '/v1/admin/operators/{id}',
  summary: 'One operator',
  permission: 'operators:read',
  params: id,
  ok: [200, 'Operator', operatorOut, true],
  errors: { 404: 'NOT_FOUND' },
});

/** The service's OpenAPI document as YAML, generated from the same Zod schemas the controllers validate with. */
export function buildOpenApiYaml(): Promise<string> {
  const document = new OpenApiGeneratorV31(
    registry.definitions,
  ).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'FleetOS Fleet Service',
      version: '0.1.0',
      description:
        'Public paths are served through the gateway. Errors are RFC 9457 problem details. Lists are cursor-paginated (`limit` at most 50).',
    },
    servers: [{ url: 'http://localhost:4002' }],
  });
  return format(stringify(document), {
    parser: 'yaml',
    singleQuote: true,
    trailingComma: 'all',
  });
}
