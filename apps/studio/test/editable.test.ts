import { describe, expect, it } from 'vitest';
import { editedText } from '../components/studio/Editable';

describe('the text an edit in place keeps', () => {
  it('turns the no-break spaces a browser writes for spaces typed in a row into plain spaces, keeping line breaks', () => {
    expect(editedText('two  spaces\nand a line ', true)).toBe('two  spaces\nand a line');
  });

  it('folds every run of white space into one space on one line', () => {
    expect(editedText(' a  b\n c ', false)).toBe('a b c');
  });
});
