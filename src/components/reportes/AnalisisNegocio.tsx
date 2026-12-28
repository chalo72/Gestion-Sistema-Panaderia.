import { useCallback, useEffect, useState } from 'react';
import { CapitalFuncionar } from '@/components/boveda/CapitalFuncionar';
import { getBovedas } from '@/lib/boveda-store';
import { useAuth } from '@/contexts/AuthContext';

/** El análisis del negocio en un solo sitio: veredicto, la cuenta y de dónde sale cada cifra. */
export function AnalisisNegocio({ formatCurrency }: { formatCurrency: (v: number) => string }) {
    const { usuario } = useAuth();
    const [bovedas, setBovedas] = useState(getBovedas);
    const recargar = useCallback(() => setBovedas(getBovedas()), []);

    useEffect(() => {
        window.addEventListener('nexus-realtime-change', recargar);
        return () => window.removeEventListener('nexus-realtime-change', recargar);
    }, [recargar]);

    return (
        <CapitalFuncionar modo="analisis" bovedas={bovedas} formatCurrency={formatCurrency} onCambio={recargar} usuario={usuario?.nombre || 'Administrador'} />
    );
}
