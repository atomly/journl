"use client";

import { Button, buttonVariants } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Field, FieldLabel } from "@acme/ui/field";
import { Spinner } from "@acme/ui/spinner";
import { toast } from "@acme/ui/toast";
import { fileToAvatarDataUrl } from "@better-auth-ui/core";
import { useAuth, useSession, useUpdateUser } from "@better-auth-ui/react";
import { cn } from "cn";
import { Trash2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { UserAvatar } from "~/components/auth/user/user-avatar";

export type ChangeAvatarProps = {
  className?: string;
};

/**
 * Better Auth UI's Base UI avatar component, with built-in file uploads.
 * @see https://better-auth-ui.com/r/base-nova/user-profile.json
 */
export function ChangeAvatar({ className }: ChangeAvatarProps) {
  const { authClient, localization, avatar } = useAuth();
  const { data: session } = useSession(authClient);

  const { mutate: updateUser, isPending: updatePending } =
    useUpdateUser(authClient);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const isPending = updatePending || isUploading || isDeleting;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = "";

    setIsUploading(true);

    try {
      const resized = await avatar.resize(file, avatar.size, avatar.extension);

      const image =
        (await avatar.upload?.(resized)) ||
        (await fileToAvatarDataUrl(resized));

      updateUser(
        { image },
        {
          onSuccess: () => {
            toast.add({
              description: localization.settings.avatarChangedSuccess,
              type: "success",
            });
          },
        },
      );
    } catch (error) {
      console.error("[Better Auth UI] Image operation failed", error);
      toast.add({
        description: localization.errors.imageUploadFailed,
        priority: "high",
        type: "error",
      });
    }

    setIsUploading(false);
  }

  /**
   * Removes the avatar on request; uploading a replacement does not call this.
   */
  function handleDelete() {
    const currentImage = session?.user.image;

    updateUser(
      { image: null },
      {
        onSuccess: () => {
          void (async () => {
            if (currentImage) {
              setIsDeleting(true);
              try {
                await avatar.delete?.(currentImage);
              } catch (error) {
                console.error("[Better Auth UI] Image operation failed", error);
                toast.add({
                  description: localization.errors.imageDeleteFailed,
                  priority: "high",
                  type: "error",
                });
                return;
              } finally {
                setIsDeleting(false);
              }
            }

            toast.add({
              description: localization.settings.avatarDeletedSuccess,
              type: "success",
            });
          })();
        },
      },
    );
  }

  return (
    <Field className={className}>
      <FieldLabel>{localization.settings.avatar}</FieldLabel>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <div className="flex items-center gap-4">
        <Button
          type="button"
          variant="ghost"
          className="size-auto rounded-full p-0"
          disabled={isPending}
          onClick={() => fileInputRef.current?.click()}
        >
          <UserAvatar className="size-12" isPending={isPending} />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(buttonVariants({ size: "sm", variant: "secondary" }))}
            disabled={!session || isPending}
          >
            {isPending && <Spinner />}

            {localization.settings.changeAvatar}
          </DropdownMenuTrigger>

          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <Upload className="text-muted-foreground" />

                {localization.settings.uploadAvatar}
              </DropdownMenuItem>

              <DropdownMenuItem
                variant="destructive"
                disabled={!session?.user.image}
                onClick={handleDelete}
              >
                <Trash2 />

                {localization.settings.deleteAvatar}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Field>
  );
}
