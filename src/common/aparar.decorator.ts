import { Transform } from 'class-transformer';

/** Remove os espaços das pontas antes de validar. Ex.: "  Ana " -> "Ana". */
export const Aparar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
