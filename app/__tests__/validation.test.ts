import { validateCredentials } from '../src/auth/validation';

test('devuelve errores asociados al correo y la contraseña', () => {
  expect(validateCredentials('no-es-correo', 'corta')).toEqual({
    email: 'Ingresa un correo válido de hasta 254 caracteres.',
    password: 'La contraseña debe tener entre 8 y 128 caracteres.',
  });
});

test('acepta los límites de longitud del contrato de autenticación', () => {
  const email = `${'a'.repeat(242)}@example.com`;

  expect(email).toHaveLength(254);
  expect(validateCredentials(email, 'p'.repeat(128))).toEqual({});
});
