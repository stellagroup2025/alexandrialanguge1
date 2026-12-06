/** Página de prueba temporal para aislar el blanco tras el footer en iPhone. */
export function Bloques({ n, desc }: { n: string; desc: string }) {
  return (
    <div>
      <h1 style={{ margin: 0, padding: '24px 16px', fontSize: 22, background: '#d46a6a', color: '#fff', textAlign: 'center' }}>
        PRUEBA {n}: {desc}
      </h1>
      {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <section
          key={i}
          style={{ height: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, background: i % 2 ? '#f2e9e9' : '#fff' }}
        >
          Prueba {n} · bloque {i}
        </section>
      ))}
      <footer style={{ background: '#1e1e1e', color: '#fff', padding: '48px 16px', textAlign: 'center', fontSize: 20 }}>
        FIN DE LA PRUEBA {n}
        <br />
        Si puedes bajar más allá de aquí, esta prueba FALLA
      </footer>
    </div>
  )
}
