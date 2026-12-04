-- Clientes
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  telefono text,
  email text,
  created_at timestamptz not null default now()
);

-- Mascotas
create table mascotas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete set null,
  nombre text not null,
  raza text,
  sexo text,
  esterilizado boolean,
  notas text,
  created_at timestamptz not null default now()
);

-- Reservas (ventas / estancias)
create table reservas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete set null,
  mascota_id uuid references mascotas(id) on delete set null,
  cliente_nombre text not null,
  mascota_nombre text,
  fecha_entrada date,
  fecha_salida date,
  transporte_entrada boolean default false,
  transporte_salida boolean default false,
  costo_transporte numeric(10,2) default 0,
  costo_adicional numeric(10,2) default 0,
  anticipo numeric(10,2) default 0,
  liquidacion numeric(10,2) default 0,
  total numeric(10,2) not null default 0,
  estatus_pago text not null default 'pendiente' check (estatus_pago in ('pendiente','parcial','pagado')),
  notas text,
  periodo_origen text,
  created_at timestamptz not null default now()
);

-- Categorias de gasto
create table categorias_gasto (
  id uuid primary key default gen_random_uuid(),
  nombre text unique not null
);

insert into categorias_gasto (nombre) values
  ('Nomina'), ('Croquetas'), ('Mantenimiento'), ('Marketing'), ('Otro');

-- Empleados
create table empleados (
  id uuid primary key default gen_random_uuid(),
  nombre text unique not null
);

-- Gastos
create table gastos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  categoria_id uuid references categorias_gasto(id),
  empleado_id uuid references empleados(id),
  descripcion text,
  monto numeric(10,2) not null,
  created_at timestamptz not null default now()
);

-- Movimientos de capital (para balance general: activos, pasivos, capital)
create table movimientos_capital (
  id uuid primary key default gen_random_uuid(),
  fecha date,
  concepto text,
  tipo text not null check (tipo in ('aportacion_capital','activo','pasivo','ingreso','gasto')),
  categoria text,
  monto numeric(12,2) not null,
  created_at timestamptz not null default now()
);

create index on reservas (fecha_entrada);
create index on gastos (fecha);
create index on movimientos_capital (fecha);
