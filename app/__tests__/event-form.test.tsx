import {
  act,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import type { ApiClient } from '../src/api/client';
import { EventForm } from '../src/components/EventForm';
import type { AddressSuggestion } from '../src/components/AddressAutocomplete';

const suggestion: AddressSuggestion = {
  address: 'Avenida Libertador 123, Santiago, Chile',
  latitude: -33.4372,
  longitude: -70.6506,
  placeId: 'place-123',
};

function mockApi(results: AddressSuggestion[] = []): ApiClient {
  return {
    request: jest.fn().mockResolvedValue(results),
  } as unknown as ApiClient;
}

afterEach(() => {
  jest.useRealTimers();
});

describe('formulario de eventos', () => {
  it('exige un título antes de guardar', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    await render(<EventForm api={mockApi()} isOnline={false} onSave={onSave} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Guardar evento' }));

    expect(screen.getByText('Escribe un título para el evento.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('no descarta texto de dirección que no venga de una sugerencia', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const api = mockApi();
    await render(<EventForm api={api} isOnline={true} onSave={onSave} />);

    await fireEvent.changeText(screen.getByLabelText('Título del evento'), 'Reunión');
    await fireEvent.changeText(screen.getByLabelText('Dirección'), 'Av');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar evento' }));

    expect(
      screen.getByText('Elige una sugerencia o borra el texto de dirección.'),
    ).toBeTruthy();
    expect(api.request).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('deshabilita la dirección sin internet y explica cuándo estará disponible', async () => {
    await render(<EventForm api={mockApi()} isOnline={false} onSave={jest.fn()} />);

    expect(screen.getByLabelText('Dirección').props.editable).toBe(false);
    expect(
      screen.getByText('Podrás añadir la dirección cuando tengas internet.'),
    ).toBeTruthy();
  });

  it('deshabilita la dirección si la API no responde y permite reintentar', async () => {
    jest.useFakeTimers();
    const api = mockApi();
    const request = api.request as jest.Mock;
    request
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce([suggestion]);
    await render(<EventForm api={api} isOnline={true} onSave={jest.fn()} />);
    const input = screen.getByLabelText('Dirección');

    await fireEvent.changeText(input, 'Santiago');
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(input.props.editable).toBe(false);
    expect(
      screen.getByText('No se pudo conectar con la API. Podrás añadir la dirección cuando vuelva la conexión.'),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Reintentar búsqueda de direcciones' }),
    );
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: suggestion.address })).toBeTruthy();
    expect(screen.getByLabelText('Dirección').props.editable).toBe(true);
  });

  it('espera 300 ms, no busca con menos de tres caracteres y cancela resultados atrasados', async () => {
    jest.useFakeTimers();
    const { promise: oldRequest, resolve: resolveOld } =
      Promise.withResolvers<AddressSuggestion[]>();
    const staleSuggestion = { ...suggestion, address: 'Resultado atrasado' };
    const freshSuggestion = { ...suggestion, address: 'Resultado actualizado' };
    const api = mockApi();
    const request = api.request as jest.Mock;
    request
      .mockImplementationOnce(() => oldRequest)
      .mockImplementationOnce(() => Promise.resolve([freshSuggestion]));
    await render(<EventForm api={api} isOnline={true} onSave={jest.fn()} />);
    const input = screen.getByLabelText('Dirección');

    await fireEvent.changeText(input, 'Av');
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(request).not.toHaveBeenCalled();

    await fireEvent.changeText(input, 'Val');
    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(request).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(request).toHaveBeenCalledTimes(1);

    const firstOptions = request.mock.calls[0][1] as { signal: AbortSignal };
    await fireEvent.changeText(input, 'Valp');
    expect(firstOptions.signal.aborted).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => {
      resolveOld([staleSuggestion]);
      await Promise.resolve();
    });
    expect(screen.queryByText(staleSuggestion.address)).toBeNull();
    expect(screen.getByRole('button', { name: freshSuggestion.address })).toBeTruthy();
  });

  it('guarda valores limpios tras elegir y luego invalida la selección si se edita', async () => {
    jest.useFakeTimers();
    const onSave = jest.fn().mockResolvedValue(undefined);
    await render(
      <EventForm api={mockApi([suggestion])} isOnline={true} onSave={onSave} />,
    );

    await fireEvent.changeText(screen.getByLabelText('Título del evento'), '  Encuentro  ');
    await fireEvent.changeText(screen.getByLabelText('Descripción del evento'), '  Charla  ');
    await fireEvent.changeText(screen.getByLabelText('Dirección'), 'Santiago');
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    await fireEvent.press(screen.getByRole('button', { name: suggestion.address }));
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar evento' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(onSave).toHaveBeenCalledWith({
      title: 'Encuentro',
      description: 'Charla',
      address: suggestion,
    });

    await fireEvent.changeText(screen.getByLabelText('Dirección'), 'Otra dirección');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar evento' }));
    expect(
      screen.getByText('Elige una sugerencia o borra el texto de dirección.'),
    ).toBeTruthy();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
