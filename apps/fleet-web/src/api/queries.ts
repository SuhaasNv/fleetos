import { useQuery } from '@tanstack/react-query';
import { fetchAll, request } from './http';
import type { Category, Location, Operator } from './types';

export const useOperator = () =>
  useQuery({
    queryKey: ['operator'],
    queryFn: () => request<Operator>('/v1/fleet/operator'),
  });

export const useLocations = () =>
  useQuery({
    queryKey: ['locations'],
    queryFn: () => fetchAll<Location>('/v1/fleet/locations'),
  });

export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    queryFn: () => fetchAll<Category>('/v1/catalog/categories'),
  });
