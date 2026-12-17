<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthAndAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_register_rejects_admin_division_and_short_password(): void
    {
        $response = $this->postJson('/api/register', [
            'nama_lengkap' => 'Hacker Admin',
            'username'     => 'hackeradmin',
            'email'        => 'hacker@example.com',
            'password'     => '123456',
            'divisi'       => 'admin',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['divisi', 'password']);
    }

    public function test_public_register_allows_penjualan_with_valid_password(): void
    {
        $response = $this->postJson('/api/register', [
            'nama_lengkap' => 'Budi Penjualan',
            'username'     => 'budi_sales',
            'email'        => 'budi@example.com',
            'password'     => 'password123',
            'divisi'       => 'penjualan',
        ]);

        $response->assertStatus(201)
            ->assertJson([
                'status' => true,
                'data'   => [
                    'username' => 'budi_sales',
                    'divisi'   => 'penjualan',
                ],
            ]);
    }

    public function test_admin_can_update_dashboard_access_and_receives_nama_lengkap(): void
    {
        $admin = User::create([
            'nama_lengkap' => 'Admin Utama',
            'username'     => 'admin1',
            'email'        => 'admin1@example.com',
            'password'     => 'password123',
            'divisi'       => 'admin',
        ]);

        $staff = User::create([
            'nama_lengkap' => 'Staff Gudang',
            'username'     => 'gudang1',
            'email'        => 'gudang1@example.com',
            'password'     => 'password123',
            'divisi'       => 'gudang',
        ]);

        $response = $this->actingAs($admin)
            ->putJson("/api/admin/dashboard-access/{$staff->id}", [
                'can_access_dashboard' => true,
            ]);

        $response->assertStatus(200)
            ->assertJson([
                'status' => true,
                'data'   => [
                    'id'                   => $staff->id,
                    'nama_lengkap'         => 'Staff Gudang',
                    'divisi'               => 'gudang',
                    'can_access_dashboard' => true,
                ],
            ]);
    }

    public function test_all_divisions_can_access_dashboard_without_admin_permission(): void
    {
        $divisions = ['admin', 'penjualan', 'gudang', 'operasional'];

        $this->mock(\App\Http\Controllers\Api\DashboardController::class, function ($mock) use ($divisions) {
            $mock->shouldReceive('index')
                ->times(count($divisions))
                ->andReturn(response()->json(['status' => true]));
        });

        foreach ($divisions as $division) {
            $user = User::create([
                'nama_lengkap' => 'User ' . $division,
                'username' => $division,
                'email' => $division . '@example.com',
                'password' => 'password123',
                'divisi' => $division,
                'can_access_dashboard' => false,
            ]);

            $this->actingAs($user)
                ->getJson('/api/dashboard')
                ->assertOk()
                ->assertJsonPath('status', true);
        }
    }
}
