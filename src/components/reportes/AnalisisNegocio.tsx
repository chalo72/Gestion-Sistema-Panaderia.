import { useCallback, useEffect, useState } from 'react';
import { CapitalFuncionar } from '@/components/boveda/CapitalFuncionar';
import { PorPagarYCierre } from '@/components/reportes/PorPagarYCierre';
import { PagosRapidos } from '@/components/boveda/PagosRapidos';
import { ReportePeriodo } from '@/components/reportes/ReportePeriodo';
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
        <>
        <ReportePeriodo formatCurrency={formatCurrency} />
        <PagosRapidos formatCurrency={formatCurrency} usuario={{ id: usuario?.id || '', nombre: usuario?.nombre || 'Administrador' }} />
        <PorPagarYCierre parte="quincena" formatCurrency={formatCurrency} />
        <CapitalFuncionar modo="analisis" bovedas={bovedas} formatCurrency={formatCurrency} onCambio={recargar} usuario={usuario?.nombre || 'Administrador'} />
        <PorPagarYCierre parte="porpagar" tengo={bovedas.reduce((s, b) => s + b.saldo, 0)} formatCurrency={formatCurrency} />
        </>
    );
}
