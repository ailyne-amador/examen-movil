export interface CredentialErrors {
  email?: string;
  password?: string;
}

export function validateCredentials(email: string, password: string): CredentialErrors {
  const errors: CredentialErrors = {};
  const normalizedEmail = email.trim();

  if (
    normalizedEmail.length === 0 ||
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    errors.email = 'Ingresa un correo válido de hasta 254 caracteres.';
  }
  if (password.length < 8 || password.length > 128) {
    errors.password = 'La contraseña debe tener entre 8 y 128 caracteres.';
  }

  return errors;
}
