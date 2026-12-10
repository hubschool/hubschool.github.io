-- 교사 확인 방법(담당자 연락 / 재직증명서)과 재직증명서 보관함. 여러 번 실행해도 됩니다.
alter table public.photo_members add column if not exists verify_method text check (verify_method in ('contact', 'doc'));
alter table public.photo_members add column if not exists proof_path text;

-- 재직증명서 보관함: 비공개. 정책을 만들지 않으므로 Edge Function(service_role)만 읽고 쓸 수 있습니다.
insert into storage.buckets (id, name, public, file_size_limit)
values ('proofs', 'proofs', false, 5242880)
on conflict (id) do update set public = false, file_size_limit = 5242880;

select 'ok' as result, count(*) from storage.buckets where id = 'proofs';
