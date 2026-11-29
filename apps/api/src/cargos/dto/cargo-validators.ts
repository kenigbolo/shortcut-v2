import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * Validates a decimal string against a minimum value.
 *
 * `@Min()` from class-validator only works on numbers, so it silently fails
 * every string. Cargo amounts are decimal strings (to avoid float rounding),
 * hence this small constraint.
 */
export function IsDecimalMin(
  minValue: number,
  validationOptions?: ValidationOptions,
) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDecimalMin',
      target: object.constructor,
      propertyName,
      constraints: [minValue],
      options: validationOptions,
      validator: {
        validate(value: unknown, args?: ValidationArguments) {
          if (typeof value !== 'string') return false;
          const numeric = Number(value);
          const min = (args?.constraints?.[0] as number) ?? 0;
          return Number.isFinite(numeric) && numeric >= min;
        },
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property} must be greater than or equal to ${args?.constraints?.[0]}`;
        },
      },
    });
  };
}

/** Rejects dates that are not strictly in the future (checked at request time). */
export function IsFutureDate(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isFutureDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return (
            value instanceof Date &&
            !Number.isNaN(value.getTime()) &&
            value.getTime() > Date.now()
          );
        },
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property} must be in the future`;
        },
      },
    });
  };
}
