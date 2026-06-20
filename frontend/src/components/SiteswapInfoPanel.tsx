import {
  Alert,
  Badge,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchSiteswapInfo } from "../api/siteswap";
import type { SiteswapInfo } from "../api/types";
import { SiteswapLadderDiagram } from "./SiteswapLadderDiagram";

const formatBoolean = (value?: boolean) => (value ? "Yes" : "No");

const getInfoItems = (info: SiteswapInfo) => [
  { label: "Valid", value: formatBoolean(info.valid) },
  { label: "Props", value: info.props ?? "—" },
  { label: "Jugglers", value: info.jugglers ?? "—" },
  { label: "Period", value: info.period ?? "—" },
  { label: "Max height", value: info.max_height ?? "—" },
  { label: "Prime", value: formatBoolean(info.is_prime) },
  { label: "Excited", value: formatBoolean(info.is_excited) },
  // ALPHA { label: 'Difficulty', value: info.difficulty ?? '—' },
  { label: "Multiplex", value: info.multiplex ?? "—" },
];

export function SiteswapInfoPanel() {
  const [searchParams] = useSearchParams();
  const [pattern, setPattern] = useState(
    () => searchParams.get("pattern") ?? "531",
  );
  const [debouncedPattern] = useDebouncedValue(pattern, 350);

  const query = useQuery({
    queryKey: ["siteswap-info", debouncedPattern],
    queryFn: () => fetchSiteswapInfo(debouncedPattern.trim()),
    enabled: debouncedPattern.trim().length > 0,
  });

  const infoItems = useMemo(
    () => (query.data ? getInfoItems(query.data) : []),
    [query.data],
  );

  return (
    <Stack gap="sm">
      <TextInput
        label="Siteswap pattern"
        placeholder="e.g. 531, 97531"
        value={pattern}
        onChange={(event) => setPattern(event.currentTarget.value)}
      />

      {query.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading siteswap info…</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert color="red" title="Unable to load siteswap info">
          {query.error.message}
        </Alert>
      ) : null}

      {query.data ? (
        <Stack gap="xs">
          <Group gap="xs">
            <Text fw={600}>{query.data.notation}</Text>
            <Badge color={query.data.valid ? "green" : "red"} variant="light">
              {query.data.valid ? "Valid" : "Invalid"}
            </Badge>
            {query.data.normalized ? (
              <Badge variant="outline">Normalized</Badge>
            ) : null}
          </Group>

          {!query.data.valid && query.data.error ? (
            <Alert color="orange" title="Parsing error">
              {query.data.error}
            </Alert>
          ) : null}

          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
            {infoItems.map((item) => (
              <Group key={item.label} justify="space-between">
                <Text size="sm" c="dimmed">
                  {item.label}
                </Text>
                <Text size="sm" fw={500}>
                  {item.value}
                </Text>
              </Group>
            ))}
          </SimpleGrid>

          {query.data.valid ? (
            <SiteswapLadderDiagram sequence={debouncedPattern.trim()} />
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
