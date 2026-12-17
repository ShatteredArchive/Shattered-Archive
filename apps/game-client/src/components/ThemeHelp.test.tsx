import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ThemeHelp from './ThemeHelp';

describe('ThemeHelp', () => {
  it('is a labelled article that says what a theme changes and what it leaves alone', () => {
    render(<ThemeHelp onBack={jest.fn()} />);

    const article = screen.getByRole('article', { name: 'Themes help' });
    expect(article).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About themes' })).toBeInTheDocument();
    expect(article).toHaveTextContent('recolours the whole client');
    expect(article).toHaveTextContent('The terminal stays black');
    expect(article).toHaveTextContent('Light themes and Dark themes');
    expect(article).toHaveTextContent('Text the game colours keeps the colours the game sends');
  });

  it('calls onBack once when Back is pressed', () => {
    const onBack = jest.fn();
    render(<ThemeHelp onBack={onBack} />);

    fireEvent.click(screen.getByRole('button', { name: /Back to layout settings/ }));

    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
