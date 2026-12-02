import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { Card, CardContent } from "@/components/ui/card";
import { TablePagination } from "@/components/TablePagination";
import { EquipmentModelDialog } from "./EquipmentModelDialog";
import { ModelSpecsTemplateDialog } from "./modelDialog/ModelSpecsTemplateDialog";
import { EquipmentModelsHeader } from "./equipmentModels/components/EquipmentModelsHeader";
import { EquipmentModelsSearchBar } from "./equipmentModels/components/EquipmentModelsSearchBar";
import { EquipmentModelsEmptyState } from "./equipmentModels/components/EquipmentModelsEmptyState";
import { EquipmentModelsTable } from "./equipmentModels/components/EquipmentModelsTable";
import { DeleteEquipmentModelDialog } from "./equipmentModels/components/DeleteEquipmentModelDialog";
import { useEquipmentModelsState } from "./equipmentModels/hooks/useEquipmentModelsState";

export function EquipmentModelsCard() {
  const {
    models,
    search,
    setSearch,
    dialogOpen,
    setDialogOpen,
    dialogSession,
    editingModel,
    deletingModel,
    setDeletingModel,
    isDeleting,
    usageStats,
    filteredModels,
    columns,
    sort,
    setSort,
    areaRef,
    paging,
    visible,
    cannotDeleteReason,
    handleOpenCreate,
    handleOpenEdit,
    handleConfirmDelete,
  } = useEquipmentModelsState();

  const myPermissions = useQuery(api.permissions.myPermissions);
  const canDesignTemplate = Boolean(
    myPermissions?.grants?.manageIncidents || myPermissions?.grants?.decideRequests,
  );
  const [designerModel, setDesignerModel] = useState<Doc<"equipmentModels"> | null>(null);

  return (
    <Card className="border-border/70 shadow-xs">
      <EquipmentModelsHeader onOpenCreate={handleOpenCreate} />

      <CardContent className="space-y-4">
        <EquipmentModelsSearchBar
          search={search}
          onSearchChange={setSearch}
          totalModels={models.length}
        />

        {filteredModels.length === 0 ? (
          <EquipmentModelsEmptyState hasSearch={Boolean(search.trim())} />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border/70">
            <EquipmentModelsTable
              columns={columns}
              sort={sort}
              onSortChange={setSort}
              visibleModels={visible}
              usageStats={usageStats}
              areaRef={areaRef}
              page={paging.page}
              onOpenEdit={handleOpenEdit}
              onOpenDelete={setDeletingModel}
              onOpenDesigner={canDesignTemplate ? setDesignerModel : undefined}
            />

            <TablePagination
              paging={paging}
              singular="modelo"
              plural="modelos"
              detail={
                search.trim() ? `${models.length} en el catálogo` : undefined
              }
            />
          </div>
        )}
      </CardContent>

      {/* Diálogo de alta / edición */}
      <EquipmentModelDialog
        key={dialogSession}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        model={editingModel}
      />

      {/* Confirmación o bloqueo de eliminación */}
      <DeleteEquipmentModelDialog
        model={deletingModel}
        cannotDeleteReason={cannotDeleteReason}
        isDeleting={isDeleting}
        onClose={() => setDeletingModel(null)}
        onConfirm={handleConfirmDelete}
      />

      <ModelSpecsTemplateDialog
        open={designerModel !== null}
        onOpenChange={(open) => {
          if (!open) setDesignerModel(null);
        }}
        model={designerModel}
      />
    </Card>
  );
}
